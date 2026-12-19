import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import OwnerPanel from './pages/OwnerPanel';
import AdminPanel from './pages/AdminPanel';
import DoctorPanel from './pages/DoctorPanel';
import PatientPanel from './pages/PatientPanel';
import Presentation from './pages/Presentation';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Presentation />} />
        <Route path="/owner/*" element={<OwnerPanel />} />
        <Route path="/admin/*" element={<AdminPanel />} />
        <Route path="/doctor/*" element={<DoctorPanel />} />
        <Route path="/patient/*" element={<PatientPanel />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
