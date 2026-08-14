import React from 'react';

export default function VideoPreview({ projectId, completedStages }) {
  if (!completedStages.includes('Video')) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        Video is not available yet. Please complete the Video generation stage.
      </div>
    );
  }

  return (
    <div>
      <h3 style={{ marginBottom: 24 }}>Video Preview</h3>
      <div style={{ background: '#000', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
        <video 
          controls 
          style={{ width: '100%', display: 'block', maxHeight: '600px' }}
          crossOrigin="anonymous"
        >
          <source src={`/api/projects/${projectId}/video`} type="video/mp4" />
          {completedStages.includes('Subtitle') && (
            <track 
              kind="subtitles" 
              src={`/api/projects/${projectId}/subtitles/vtt`} 
              srcLang="en" 
              label="English" 
              default 
            />
          )}
          Your browser does not support the video tag.
        </video>
      </div>
    </div>
  );
}
