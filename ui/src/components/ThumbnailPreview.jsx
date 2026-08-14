import React from 'react';

export default function ThumbnailPreview({ projectId, completedStages }) {
  if (!completedStages.includes('Thumbnail')) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        Thumbnail is not available yet. Please complete the Thumbnail generation stage.
      </div>
    );
  }

  return (
    <div>
      <h3 style={{ marginBottom: 24 }}>Thumbnail Preview</h3>
      <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', overflow: 'hidden', background: '#000' }}>
        <img 
          src={`/api/projects/${projectId}/thumbnail`} 
          alt="Video Thumbnail" 
          style={{ width: '100%', display: 'block', objectFit: 'contain', maxHeight: '600px' }} 
        />
      </div>
    </div>
  );
}
