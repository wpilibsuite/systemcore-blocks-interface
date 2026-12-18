import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import "./i18n/config.ts"
import { loadRobotPyData } from './blocks/utils/robotpy_data_loader';
import reportWebVitals from './reportWebVitals';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
// The blocks and toolbox use the RobotPy data synchronously, so it is loaded before the app starts.
loadRobotPyData().then(() => {
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}).catch((e) => {
  console.error('Failed to load the RobotPy data:', e);
  // The translations might not have loaded either, so this isn't translated.
  root.render(<p>WPILib Blocks could not be loaded. Please reload the page.</p>);
});

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
