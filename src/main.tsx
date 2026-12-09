import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import '@fontsource/orbitron/500.css'
import '@fontsource/orbitron/700.css'
import './styles.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
