import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import './InterviewEntry.css';

const HR_SERVICE_URL = process.env.REACT_APP_HR_SERVICE_URL || 'http://localhost:5001';

function InterviewEntry() {
  const navigate = useNavigate();

  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState({
    name: '',
    email: '',
    linkedin: '',
    jobTitle: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [jobsLoading, setJobsLoading] = useState(true);

  // Load job list on mount
  useEffect(() => {
    fetch(`${HR_SERVICE_URL}/api/jobs`)
      .then(r => r.json())
      .then(data => {
        if (data.success) setJobs(data.jobs);
      })
      .catch(() => setError('Failed to load job listings. Please refresh.'))
      .finally(() => setJobsLoading(false));
  }, []);

  function handleChange(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (!form.name.trim() || !form.email.trim() || !form.linkedin.trim() || !form.jobTitle) {
      setError('Please fill in all required fields.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(form.email)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await fetch(`${HR_SERVICE_URL}/api/interview/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });

      const data = await res.json();

      if (!data.success) {
        setError(data.message || 'Failed to start interview.');
        return;
      }

      // Pass session data to interview room
      navigate('/interview/room', {
        state: {
          sessionId: data.sessionId,
          openingMessage: data.message,
          candidate: form
        }
      });
    } catch (err) {
      setError('Could not connect to the interview service. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="entry-container">
      <div className="entry-card">
        {/* Header */}
        <div className="entry-header">
          <div className="entry-logo">
            <span className="logo-icon">🤖</span>
          </div>
          <h1 className="entry-title">Virtual HR Interview</h1>
          <p className="entry-subtitle">
            Please fill in your details to begin your interview session.
          </p>
        </div>

        {/* Form */}
        <form className="entry-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="name">Full Name <span className="required">*</span></label>
            <input
              id="name"
              name="name"
              type="text"
              placeholder="John Smith"
              value={form.name}
              onChange={handleChange}
              disabled={loading}
              autoComplete="name"
            />
          </div>

          <div className="form-group">
            <label htmlFor="email">Email Address <span className="required">*</span></label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="john@example.com"
              value={form.email}
              onChange={handleChange}
              disabled={loading}
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label htmlFor="linkedin">LinkedIn Profile URL <span className="required">*</span></label>
            <input
              id="linkedin"
              name="linkedin"
              type="url"
              placeholder="https://linkedin.com/in/yourprofile"
              value={form.linkedin}
              onChange={handleChange}
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="jobTitle">Position Applying For <span className="required">*</span></label>
            {jobsLoading ? (
              <div className="select-loading">Loading positions...</div>
            ) : (
              <select
                id="jobTitle"
                name="jobTitle"
                value={form.jobTitle}
                onChange={handleChange}
                disabled={loading}
              >
                <option value="">Select a position</option>
                {jobs.map(job => (
                  <option key={job.title} value={job.title}>
                    {job.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {error && (
            <div className="entry-error" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="entry-btn"
            disabled={loading || jobsLoading}
          >
            {loading ? (
              <span className="btn-loading">
                <span className="spinner" aria-hidden="true"></span>
                Connecting...
              </span>
            ) : (
              'Start Interview'
            )}
          </button>
        </form>

        {/* Notice */}
        <p className="entry-notice">
          By joining this interview, you agree that your session data including
          IP address and location will be recorded for verification purposes.
        </p>
      </div>
    </div>
  );
}

export default InterviewEntry;
