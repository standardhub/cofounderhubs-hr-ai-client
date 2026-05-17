import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './InterviewRoom.css';

const HR_SERVICE_URL = process.env.REACT_APP_HR_SERVICE_URL || 'http://localhost:5001';

// ── Speech helpers ────────────────────────────────────────────────────────────

function getSpeechRecognition() {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return null;
  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-US';
  return recognition;
}

function speak(text, onEnd) {
  // Strip the INTERVIEW_COMPLETE token before speaking
  const clean = text.replace('INTERVIEW_COMPLETE', '').trim();
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.rate = 1.0;
  utterance.pitch = 1.0;
  utterance.volume = 1.0;

  // Prefer a natural English voice if available
  const voices = window.speechSynthesis.getVoices();
  const preferred = voices.find(
    v => v.lang === 'en-US' && v.name.toLowerCase().includes('female')
  ) || voices.find(v => v.lang === 'en-US') || voices[0];
  if (preferred) utterance.voice = preferred;

  if (onEnd) utterance.onend = onEnd;
  window.speechSynthesis.speak(utterance);
}

// ── Component ─────────────────────────────────────────────────────────────────

function InterviewRoom() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state;

  // Redirect if accessed directly without session
  useEffect(() => {
    if (!state?.sessionId) {
      navigate('/interview');
    }
  }, [state, navigate]);

  const { sessionId, openingMessage, candidate } = state || {};

  // Conversation history — sent to backend with every request
  const [history, setHistory] = useState([
    { role: 'assistant', content: openingMessage || '' }
  ]);

  // UI state
  const [status, setStatus] = useState('speaking'); // speaking | listening | thinking | idle | ended
  const [currentAiText, setCurrentAiText] = useState(openingMessage || '');
  const [transcript, setTranscript] = useState([
    { role: 'assistant', content: openingMessage || '', time: new Date() }
  ]);
  const [error, setError] = useState('');
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [interviewEnded, setInterviewEnded] = useState(false);
  const [summary, setSummary] = useState(null);

  // Timers
  const [localTime, setLocalTime] = useState(new Date());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const startTimeRef = useRef(Date.now());
  const elapsedRef = useRef(null);
  const localTimeRef = useRef(null);

  // Refs
  const recognitionRef = useRef(null);
  const transcriptEndRef = useRef(null);
  const isMountedRef = useRef(true);

  // Stable function refs — break the circular useCallback dependency
  const sendMessageRef = useRef(null);
  const startListeningRef = useRef(null);

  // ── Timers ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    // Local clock — update every second
    localTimeRef.current = setInterval(() => {
      if (isMountedRef.current) setLocalTime(new Date());
    }, 1000);

    // Meeting duration — update every second
    elapsedRef.current = setInterval(() => {
      if (isMountedRef.current) {
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }
    }, 1000);

    return () => {
      clearInterval(localTimeRef.current);
      clearInterval(elapsedRef.current);
    };
  }, []);

  // ── Auto-scroll transcript ──────────────────────────────────────────────────

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  // ── Cleanup on unmount ──────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      window.speechSynthesis.cancel();
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch (_) {}
      }
    };
  }, []);

  // ── Speak opening message on load ───────────────────────────────────────────

  useEffect(() => {
    if (!openingMessage) return;
    // Small delay to let voices load
    const t = setTimeout(() => {
      speak(openingMessage, () => {
        if (isMountedRef.current) startListeningRef.current?.();
      });
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── End interview ───────────────────────────────────────────────────────────

  const endInterview = useCallback(async (reason = 'completed') => {
    if (interviewEnded) return;
    setInterviewEnded(true);
    setStatus('ended');
    window.speechSynthesis.cancel();
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch (_) {}
    }
    clearInterval(elapsedRef.current);
    clearInterval(localTimeRef.current);

    try {
      const res = await fetch(`${HR_SERVICE_URL}/api/interview/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, reason })
      });
      const data = await res.json();
      if (data.success && data.summary) {
        setSummary(data.summary);
      }
    } catch (err) {
      console.error('Failed to save interview:', err);
    }
  }, [interviewEnded, sessionId]);

  // ── Send candidate message to AI ────────────────────────────────────────────

  // Defined as a plain function and stored in a ref so startListening can call
  // it without creating a circular useCallback dependency.
  const sendMessage = useCallback(async (text) => {
    if (!text.trim() || interviewEnded) return;

    setStatus('thinking');
    setError('');

    // Add candidate message to local transcript
    const userEntry = { role: 'user', content: text, time: new Date() };
    const newHistory = [...history, { role: 'user', content: text }];
    setHistory(newHistory);
    setTranscript(prev => [...prev, userEntry]);

    try {
      const res = await fetch(`${HR_SERVICE_URL}/api/interview/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          message: text,
          history: newHistory
        })
      });

      const data = await res.json();

      if (!data.success) {
        setError(data.message || 'Something went wrong. Please speak again.');
        setStatus('idle');
        return;
      }

      const aiText = data.message;
      const isComplete = data.isComplete;

      // Clean display text (remove token)
      const displayText = aiText.replace('INTERVIEW_COMPLETE', '').trim();

      // Update history and transcript
      setHistory(prev => [...prev, { role: 'assistant', content: aiText }]);
      setCurrentAiText(displayText);
      setTranscript(prev => [
        ...prev,
        { role: 'assistant', content: displayText, time: new Date() }
      ]);

      setStatus('speaking');

      speak(displayText, () => {
        if (!isMountedRef.current) return;
        if (isComplete) {
          // Auto-end after AI finishes speaking the closing message
          setTimeout(() => endInterview('completed'), 1500);
        } else {
          // Call via ref to avoid circular dependency with startListening
          startListeningRef.current?.();
        }
      });
    } catch (err) {
      if (isMountedRef.current) {
        setError('Connection error. Please check your internet and try again.');
        setStatus('idle');
      }
    }
  }, [history, sessionId, interviewEnded, endInterview]);

  // Keep ref in sync with latest sendMessage
  sendMessageRef.current = sendMessage;

  // ── Speech recognition ──────────────────────────────────────────────────────

  const startListening = useCallback(() => {
    if (interviewEnded) return;

    const recognition = getSpeechRecognition();
    if (!recognition) {
      setError('Speech recognition is not supported in your browser. Please use Chrome.');
      return;
    }

    recognitionRef.current = recognition;
    setStatus('listening');

    recognition.onresult = (event) => {
      const text = event.results[0][0].transcript;
      if (text.trim()) {
        // Call via ref to avoid circular dependency with sendMessage
        sendMessageRef.current?.(text);
      }
    };

    recognition.onerror = (event) => {
      if (!isMountedRef.current) return;
      if (event.error === 'no-speech') {
        // Restart listening if no speech detected
        setStatus('idle');
        setTimeout(() => {
          if (isMountedRef.current && !interviewEnded) startListeningRef.current?.();
        }, 1000);
      } else if (event.error !== 'aborted') {
        setError(`Microphone error: ${event.error}. Please check permissions.`);
        setStatus('idle');
      }
    };

    recognition.onend = () => {
      // handled by onresult or onerror
    };

    try {
      recognition.start();
    } catch (err) {
      setError('Could not start microphone. Please allow microphone access.');
      setStatus('idle');
    }
  }, [interviewEnded]);

  // Keep ref in sync with latest startListening
  startListeningRef.current = startListening;

  // ── Manual mic toggle ───────────────────────────────────────────────────────

  function handleMicClick() {
    if (status === 'listening') {
      try { recognitionRef.current?.stop(); } catch (_) {}
      setStatus('idle');
    } else if (status === 'idle') {
      startListeningRef.current?.();
    }
  }

  // ── End button handlers ─────────────────────────────────────────────────────

  function handleEndClick() {
    setShowEndConfirm(true);
    window.speechSynthesis.cancel();
    try { recognitionRef.current?.abort(); } catch (_) {}
    setStatus('idle');
  }

  function confirmEnd() {
    setShowEndConfirm(false);
    endInterview('manual');
  }

  function cancelEnd() {
    setShowEndConfirm(false);
    if (!interviewEnded) startListeningRef.current?.();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  function formatElapsed(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatLocalTime(date) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function getStatusLabel() {
    switch (status) {
      case 'speaking': return 'AI is speaking...';
      case 'listening': return 'Listening — speak now';
      case 'thinking': return 'Processing...';
      case 'idle': return 'Click mic to speak';
      case 'ended': return 'Interview ended';
      default: return '';
    }
  }

  function getStatusClass() {
    switch (status) {
      case 'speaking': return 'status-speaking';
      case 'listening': return 'status-listening';
      case 'thinking': return 'status-thinking';
      case 'ended': return 'status-ended';
      default: return 'status-idle';
    }
  }

  // ── Render: Interview Ended ─────────────────────────────────────────────────

  if (interviewEnded) {
    return (
      <div className="room-container">
        <div className="ended-card">
          <div className="ended-icon">✅</div>
          <h2 className="ended-title">Interview Complete</h2>
          <p className="ended-subtitle">
            Thank you, {candidate?.name}. Your interview has been recorded.
            Our team will review it and get back to you within a few business days.
          </p>

          <div className="ended-stats">
            <div className="stat">
              <span className="stat-label">Duration</span>
              <span className="stat-value">{formatElapsed(elapsedSeconds)}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Position</span>
              <span className="stat-value">{candidate?.jobTitle}</span>
            </div>
          </div>

          {summary && (
            <div className="summary-card">
              <h3 className="summary-title">Interview Summary</h3>
              <p className="summary-impression">{summary.overallImpression}</p>
              <div className="summary-scores">
                <div className="score-item">
                  <span className="score-label">HR Score</span>
                  <span className="score-value">{summary.hrScore}/10</span>
                </div>
                <div className="score-item">
                  <span className="score-label">Tech Score</span>
                  <span className="score-value">{summary.techScore}/10</span>
                </div>
                <div className="score-item">
                  <span className="score-label">Recommendation</span>
                  <span className={`score-value rec-${summary.recommendation}`}>
                    {summary.recommendation?.toUpperCase()}
                  </span>
                </div>
              </div>
              {summary.keyPoints?.length > 0 && (
                <ul className="summary-points">
                  {summary.keyPoints.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            className="ended-btn"
            onClick={() => navigate('/')}
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── Render: Active Interview ────────────────────────────────────────────────

  return (
    <div className="room-container">
      {/* Top bar */}
      <div className="room-topbar">
        <div className="topbar-left">
          <span className="topbar-name">{candidate?.name}</span>
          <span className="topbar-role">{candidate?.jobTitle}</span>
        </div>
        <div className="topbar-right">
          <div className="time-block">
            <span className="time-label">Local</span>
            <span className="time-value">{formatLocalTime(localTime)}</span>
          </div>
          <div className="time-block">
            <span className="time-label">Meeting</span>
            <span className="time-value meeting-timer">{formatElapsed(elapsedSeconds)}</span>
          </div>
        </div>
      </div>

      {/* Main area */}
      <div className="room-main">
        {/* AI avatar */}
        <div className="ai-section">
          <div className={`ai-avatar ${status === 'speaking' ? 'avatar-speaking' : ''}`}>
            <span className="avatar-icon">🤖</span>
            {status === 'speaking' && (
              <div className="speaking-rings">
                <div className="ring ring-1"></div>
                <div className="ring ring-2"></div>
                <div className="ring ring-3"></div>
              </div>
            )}
          </div>
          <div className="ai-name">Alex — HR Officer</div>
          <div className={`status-badge ${getStatusClass()}`}>
            {getStatusLabel()}
          </div>
          {currentAiText && (
            <div className="ai-speech-bubble">
              <p>{currentAiText}</p>
            </div>
          )}
        </div>

        {/* Transcript */}
        <div className="transcript-panel">
          <div className="transcript-header">Conversation</div>
          <div className="transcript-body">
            {transcript.map((entry, i) => (
              <div
                key={i}
                className={`transcript-entry ${entry.role === 'user' ? 'entry-user' : 'entry-ai'}`}
              >
                <span className="entry-label">
                  {entry.role === 'user' ? candidate?.name || 'You' : 'Alex'}
                </span>
                <p className="entry-text">{entry.content}</p>
                <span className="entry-time">
                  {entry.time?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="room-error" role="alert">
          {error}
          <button className="error-dismiss" onClick={() => setError('')}>✕</button>
        </div>
      )}

      {/* Controls */}
      <div className="room-controls">
        <button
          className={`mic-btn ${status === 'listening' ? 'mic-active' : ''}`}
          onClick={handleMicClick}
          disabled={status === 'speaking' || status === 'thinking' || status === 'ended'}
          aria-label={status === 'listening' ? 'Stop listening' : 'Start speaking'}
          title={status === 'listening' ? 'Stop' : 'Speak'}
        >
          {status === 'listening' ? '🔴' : '🎤'}
          <span className="btn-label">
            {status === 'listening' ? 'Stop' : 'Speak'}
          </span>
        </button>

        <button
          className="end-btn"
          onClick={handleEndClick}
          aria-label="End interview"
        >
          📵
          <span className="btn-label">End Meeting</span>
        </button>
      </div>

      {/* End confirmation modal */}
      {showEndConfirm && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3 className="modal-title">End Interview?</h3>
            <p className="modal-text">
              Are you sure you want to end the interview? Your session will be saved.
            </p>
            <div className="modal-actions">
              <button className="modal-cancel" onClick={cancelEnd}>
                Continue Interview
              </button>
              <button className="modal-confirm" onClick={confirmEnd}>
                Yes, End Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default InterviewRoom;
