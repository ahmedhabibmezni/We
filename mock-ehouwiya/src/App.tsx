import { Routes, Route, Navigate } from 'react-router-dom';
import Home from './pages/Home';
import AuthorizeConsent from './pages/AuthorizeConsent';
import Callback from './pages/Callback';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/authorize" element={<AuthorizeConsent />} />
      <Route path="/callback" element={<Callback />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
