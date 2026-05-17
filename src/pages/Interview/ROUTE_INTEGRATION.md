# How to add Interview routes to your existing React app

In your main App.js (or wherever you define routes), add:

```js
import { InterviewEntry, InterviewRoom } from './pages/Interview';

// Inside your <Routes> block:
<Route path="/interview" element={<InterviewEntry />} />
<Route path="/interview/room" element={<InterviewRoom />} />
```

Full example App.js snippet:

```js
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { InterviewEntry, InterviewRoom } from './pages/Interview';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* ...your existing routes... */}
        <Route path="/interview" element={<InterviewEntry />} />
        <Route path="/interview/room" element={<InterviewRoom />} />
      </Routes>
    </BrowserRouter>
  );
}
```

Also create a .env file in your frontend root:
  REACT_APP_HR_SERVICE_URL=http://localhost:5001
