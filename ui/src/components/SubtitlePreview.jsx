import React, { useState, useEffect } from 'react';

export default function SubtitlePreview({ projectId, completedStages }) {
  const [vttContent, setVttContent] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (completedStages.includes('Subtitle')) {
      setLoading(true);
      fetch(`/api/projects/${projectId}/subtitles/vtt`)
        .then(res => res.text())
        .then(text => setVttContent(text))
        .catch(e => console.error(e))
        .finally(() => setLoading(false));
    }
  }, [projectId, completedStages]);

  if (!completedStages.includes('Subtitle')) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        Subtitles are not available yet. Please complete the Subtitle generation stage.
      </div>
    );
  }

  return (
    <div>
      <h3 style={{ marginBottom: 24 }}>Subtitle Preview (VTT)</h3>
      {loading ? (
        <div>Loading subtitles...</div>
      ) : (
        <pre style={{ 
          background: 'var(--bg-dark)', 
          padding: 16, 
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border-subtle)',
          overflowX: 'auto',
          whiteSpace: 'pre-wrap',
          fontFamily: 'monospace',
          fontSize: '0.9rem'
        }}>
          {vttContent}
        </pre>
      )}
    </div>
  );
}
