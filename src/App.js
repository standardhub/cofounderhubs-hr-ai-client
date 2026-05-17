import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { InterviewEntry, InterviewRoom } from './pages/Interview';
import './App.css';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Redirect root to interview entry */}
        <Route path="/" element={<Navigate to="/interview" replace />} />

        {/* Interview pages */}
        <Route path="/interview" element={<InterviewEntry />} />
        <Route path="/interview/room" element={<InterviewRoom />} />

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/interview" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
