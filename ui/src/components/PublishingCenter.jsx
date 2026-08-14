import React, { useState, useEffect, useRef } from 'react';
import { UploadCloud, CheckCircle, AlertCircle, XCircle } from 'lucide-react';

export default function PublishingCenter({ projectId, project }) {
  const [privacy, setPrivacy] = useState('private');
  const [dryRun, setDryRun] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  
  const [jobId, setJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState(null);
  
  const pollTimer = useRef(null);

  useEffect(() => {
    return () => stopPolling();
  }, []);

  useEffect(() => {
    if (jobId && !pollTimer.current) {
      if (!jobStatus || (jobStatus.status !== 'COMPLETED' && jobStatus.status !== 'FAILED' && jobStatus.status !== 'CANCELLED')) {
        startPolling();
      }
    }
  }, [jobId, jobStatus]);

  const pollStatus = async () => {
    if (!jobId) return;
    try {
      const res = await fetch(`/api/publish-status/${jobId}`);
      const json = await res.json();
      if (json.success) {
        setJobStatus(json.data);
        if (json.data.status === 'COMPLETED' || json.data.status === 'FAILED' || json.data.status === 'CANCELLED') {
          stopPolling();
          setPublishing(false);
        }
      }
    } catch (e) {}
  };

  const startPolling = () => {
    if (pollTimer.current) return;
    pollTimer.current = setInterval(pollStatus, 2000);
  };

  const stopPolling = () => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  };

  const handlePublishClick = () => {
    setConfirming(true);
  };

  const handleConfirmPublish = async () => {
    setConfirming(false);
    setPublishing(true);
    setJobStatus(null);
    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          platform: 'youtube',
          privacy,
          dryRun
        })
      });
      const json = await res.json();
      if (json.success) {
        setJobId(json.jobId);
        startPolling();
      } else {
        setJobStatus({ status: 'FAILED', error: json.error?.message || 'Publishing initialization failed' });
        setPublishing(false);
      }
    } catch (e) {
      setJobStatus({ status: 'FAILED', error: e.message });
      setPublishing(false);
    }
  };

  const handleCancel = async () => {
    if (!jobId) return;
    try {
      await fetch(`/api/publish-cancel/${jobId}`, { method: 'POST' });
    } catch (e) {}
  };

  const completedStages = project.manifest.completedStages || [];
  const canPublish = completedStages.includes('SEO');

  if (!canPublish) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        Project is not ready for publishing. Please complete all generation stages up to SEO.
      </div>
    );
  }

  // Pre-existing published status (if loaded project is already published)
  if (project.publish && project.publish.published && !publishing && !jobId) {
    return (
      <div>
        <h3 style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)' }}>
          <CheckCircle size={20} /> Already Published
        </h3>
        <div className="card" style={{ display: 'grid', gap: 16 }}>
          <div><strong>Platform:</strong> {project.publish.platform}</div>
          <div><strong>Remote ID:</strong> {project.publish.remoteVideoId}</div>
          {project.publish.remoteUrl && (
            <div><strong>URL:</strong> <a href={project.publish.remoteUrl} target="_blank" rel="noreferrer">{project.publish.remoteUrl}</a></div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <h3 style={{ marginBottom: 24 }}>Publishing Center</h3>

      {!publishing && !jobId && !confirming && (
        <div className="card" style={{ display: 'grid', gap: 16, maxWidth: 500 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Platform</label>
            <select disabled style={{ width: '100%', opacity: 0.8 }}>
              <option value="youtube">YouTube</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Privacy</label>
            <select value={privacy} onChange={e => setPrivacy(e.target.value)} style={{ width: '100%' }}>
              <option value="private">Private</option>
              <option value="unlisted">Unlisted</option>
              <option value="public">Public</option>
            </select>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>Default is strictly Private.</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" id="dryrun" checked={dryRun} onChange={e => setDryRun(e.target.checked)} />
            <label htmlFor="dryrun" style={{ fontSize: '0.9rem' }}>Enable Dry-Run (Validate but do not upload)</label>
          </div>
          <button className="btn-primary" onClick={handlePublishClick} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 }}>
            <UploadCloud size={16} /> Publish
          </button>
        </div>
      )}

      {confirming && (
        <div className="card" style={{ maxWidth: 500, border: '1px solid var(--warning)' }}>
          <h4 style={{ marginBottom: 16, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={18} /> Confirm Publishing
          </h4>
          <div style={{ marginBottom: 16, fontSize: '0.95rem' }}>
            <strong>Title:</strong> {project.seo?.primaryTitle || project.metadata.topic}<br/>
            <strong>Platform:</strong> YouTube<br/>
            <strong>Privacy:</strong> {privacy.toUpperCase()}<br/>
            <strong>Dry Run:</strong> {dryRun ? 'YES' : 'NO'}
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="btn-secondary" onClick={() => setConfirming(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleConfirmPublish} style={{ background: 'var(--success)' }}>Confirm Publish</button>
          </div>
        </div>
      )}

      {(publishing || jobId) && jobStatus && (
        <div className="card" style={{ maxWidth: 600 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <h4 style={{ margin: 0 }}>Upload Progress</h4>
            <span className={`badge ${jobStatus.status === 'COMPLETED' ? 'completed' : jobStatus.status === 'FAILED' ? 'failed' : 'running'}`}>
              {jobStatus.status}
            </span>
          </div>
          
          <div style={{ marginBottom: 8, fontSize: '0.9rem' }}><strong>Stage:</strong> {jobStatus.stage}</div>
          
          <div style={{ height: 8, background: 'var(--bg-dark)', borderRadius: 4, overflow: 'hidden', marginBottom: 16 }}>
            <div style={{ height: '100%', width: `${jobStatus.percentage || 0}%`, background: 'var(--accent-primary)', transition: 'width 0.5s' }} />
          </div>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            <span>{jobStatus.percentage || 0}%</span>
            <span>{Math.round((jobStatus.bytesUploaded || 0) / 1024 / 1024)} MB / {Math.round((jobStatus.totalBytes || 1) / 1024 / 1024)} MB</span>
          </div>

          {jobStatus.error && (
            <div style={{ padding: 12, marginTop: 16, background: 'rgba(239, 68, 68, 0.15)', color: 'var(--error)', borderRadius: 'var(--radius-md)', fontSize: '0.9rem' }}>
              <strong>Error:</strong> {typeof jobStatus.error === 'object' ? jobStatus.error.message : jobStatus.error}
            </div>
          )}

          {jobStatus.status === 'COMPLETED' && jobStatus.result && (
            <div style={{ padding: 12, marginTop: 16, background: 'rgba(16, 185, 129, 0.15)', color: 'var(--success)', borderRadius: 'var(--radius-md)', fontSize: '0.9rem' }}>
              <strong>Success:</strong> Remote ID {jobStatus.result.remoteVideoId}
            </div>
          )}

          {jobStatus.status === 'RUNNING' && (
            <button className="btn-secondary" onClick={handleCancel} style={{ marginTop: 24, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--error)', borderColor: 'var(--error)' }}>
              <XCircle size={16} /> Cancel Upload
            </button>
          )}

          {(jobStatus.status === 'FAILED' || jobStatus.status === 'CANCELLED') && (
            <button className="btn-primary" onClick={() => { setJobId(null); setJobStatus(null); setPublishing(false); }} style={{ marginTop: 24 }}>
              Try Again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
