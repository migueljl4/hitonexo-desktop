import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App, runCommand } from './App';
import { bridge, openPath } from './files';

createRoot(document.getElementById('root')!).render(<App />);

bridge().onCommand((cmd, arg) => runCommand(cmd, arg));
bridge()
  .rendererReady()
  .then(({ openFile }) => {
    if (openFile) openPath(openFile);
  });
