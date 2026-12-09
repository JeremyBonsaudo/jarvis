"""Philips Hue Bluetooth bulbs (no bridge), driven by main.cjs.

stdin: one JSON command per line, {"addr": "..." | "all", "on": bool, "bri": 1-254, "ct": 153-454}.
stdout: one JSON line per state change, {"lights": [{addr, name, ok, on, bri, ct}]}.
GATT layout is reverse engineered (no official doc): 0002 on/off, 0003 brightness, 0004 color temp in mireds.
"""
import asyncio
import json
import struct
import sys

from bleak import BleakClient

# shortcut: bedroom bulbs found by a BLE scan, re-scan (service fe0f) when a bulb is added or replaced.
BULBS = {
    "C5:67:07:37:2F:92": "Lampe Chambre",
    "C1:F4:CB:D1:ED:F3": "Lampe chambre 2",
    "EC:96:7A:BD:6A:84": "Lampe chambre 3",
}
P = "932c32bd-%s-47a2-835a-a8d455b859dd"
ON, BRI, CT = P % "0002", P % "0003", P % "0004"

clients = {}
state = {a: {"addr": a, "name": n, "ok": False, "on": False, "bri": 0, "ct": 300} for a, n in BULBS.items()}


def emit():
    print(json.dumps({"lights": list(state.values())}), flush=True)


def lost(addr):
    state[addr]["ok"] = False
    clients.pop(addr, None)
    emit()


async def connect(addr, lock):
    """Keep one bulb connected, retrying every 10 s while it is off the mains or out of range."""
    while True:
        if addr not in clients:
            c = BleakClient(addr, timeout=15, disconnected_callback=lambda _c: lost(addr))
            try:
                # One connect at a time: parallel connects on WinRT return an empty GATT table.
                async with lock:
                    await c.connect()
                    await c.pair()  # bulbs refuse GATT reads until bonded; no-op once Windows has the bond
                s = state[addr]
                s["on"] = bool((await c.read_gatt_char(ON))[0])
                s["bri"] = (await c.read_gatt_char(BRI))[0]
                s["ct"] = struct.unpack("<H", await c.read_gatt_char(CT))[0]
                s["ok"] = True
                clients[addr] = c
                emit()
            except Exception as e:
                print(f"{addr}: {e!r}", file=sys.stderr, flush=True)
                try:
                    await c.disconnect()
                except Exception:
                    pass
        await asyncio.sleep(10)


async def apply(cmd):
    targets = list(BULBS) if cmd.get("addr") == "all" else [cmd.get("addr")]
    for addr in targets:
        c = clients.get(addr)
        if not c:
            continue
        s = state[addr]
        try:
            if "on" in cmd:
                await c.write_gatt_char(ON, bytes([1 if cmd["on"] else 0]), response=True)
                s["on"] = bool(cmd["on"])
            if "bri" in cmd:
                s["bri"] = max(1, min(254, int(cmd["bri"])))
                await c.write_gatt_char(BRI, bytes([s["bri"]]), response=True)
            if "ct" in cmd:
                s["ct"] = max(153, min(454, int(cmd["ct"])))
                await c.write_gatt_char(CT, struct.pack("<H", s["ct"]), response=True)
        except Exception as e:
            print(f"{addr}: {e!r}", file=sys.stderr, flush=True)
    emit()


async def main():
    emit()
    lock = asyncio.Lock()
    tasks = [asyncio.create_task(connect(a, lock)) for a in BULBS]  # kept referenced so they are not collected
    loop = asyncio.get_running_loop()
    while line := await loop.run_in_executor(None, sys.stdin.readline):
        try:
            await apply(json.loads(line))
        except ValueError:
            pass


if __name__ == "__main__":
    asyncio.run(main())
