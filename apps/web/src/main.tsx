import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: it mounts the 3D viewer twice in dev, which wastes a full
// model load and makes camera/selection state race between two viewers.
createRoot(document.getElementById('root')!).render(<App />);
