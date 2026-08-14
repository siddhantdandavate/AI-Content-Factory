import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Play, RefreshCw, UploadCloud, FileText, Image as ImageIcon, CheckCircle, Circle, PlayCircle, LayoutDashboard, AlertCircle } from 'lucide-react';
import VideoPreview from '../components/VideoPreview';
import SubtitlePreview from '../components/SubtitlePreview';
import ThumbnailPreview from '../components/ThumbnailPreview';
import SeoEditor from '../components/SeoEditor';
import PublishingCenter from '../components/PublishingCenter';

const STAGES = ['INITIALIZING', 'SCRIPT', 'SCENE', 'IMAGE', 'VOICE', 'TIMELINE', 'VIDEO', 'SUBTITLE', 'THUMBNAIL', 'SEO', 'DONE'];

export default function ProjectWorkspace() {
  const { id } = useParams();
  const [project, setProject] = useState(null);
  const [status, setStatus] = useState(null);
  const [activeTab, setActiveTab] = useState('pipeline');
  const [loading, setLoading] = useState(true);
  const pollTimer = useRef(null);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    fetchProjectData();
    return () => {
      isMounted.current = false;
      stopPolling();
    };
  }, [id]);

  useEffect(() => {
    if (status && status.status === 'RUNNING' && !pollTimer.current) {
      startPolling();
    } else if (status && status.status !== 'RUNNING' && pollTimer.current) {
      stopPolling();
      // Only re-fetch final state if we aren't unmounting
      if (isMounted.current) {
         fetchProjectData();
      }
    }
  }, [status]);

  const fetchProjectData = async () => {
    try {
      const res = await fetch(`/api/projects/${id}`);
      const json = await res.json();
      if (json.success && isMounted.current) {
        setProject(json.data);
      }
      
      const statusRes = await fetch(`/api/project-status/${id}`);
      const statusJson = await statusRes.json();
      if (statusJson.success && isMounted.current) {
        setStatus(statusJson);
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (isMounted.current) setLoading(false);
    }
  };

  const pollStatus = async () => {
    if (!isMounted.current) return;
    try {
      const statusRes = await fetch(`/api/project-status/${id}`);
      const statusJson = await statusRes.json();
      if (statusJson.success && isMounted.current) {
        setStatus(statusJson);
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

  const handleGenerate = async () => {
    try {
      setStatus({ ...status, status: 'RUNNING' });
      await fetch(`/api/projects/${id}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: project.metadata.topic })
      });
    } catch (e) {
      console.error(e);
      setStatus({ ...status, status: 'FAILED', error: e.message });
    }
  };

  if (loading || !project) return <div style={{padding: 24}}>Loading workspace...</div>;

  const isGenerating = status?.status === 'RUNNING';
  const completedStages = status?.completedStages || project.manifest?.completedStages || [];
  
  // Backwards compatibility for legacy stage names in UI
  const legacyToNewStageMap = {
      'Init': 'INITIALIZING',
      'Script': 'SCRIPT',
      'Scene': 'SCENE',
      'Image': 'IMAGE',
      'Voice': 'VOICE',
      'Timeline': 'TIMELINE',
      'Video': 'VIDEO',
      'Subtitle': 'SUBTITLE',
      'Thumbnail': 'THUMBNAIL',
      'SEO': 'SEO',
      'DONE': 'DONE'
  };
  const normalizedCompleted = completedStages.map(s => legacyToNewStageMap[s] || s.toUpperCase());

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <Link to="/" className="btn-secondary" style={{ padding: '8px' }}><ArrowLeft size={18} /></Link>
        <div>
          <h2 style={{ margin: 0 }}>{project.metadata.topic}</h2>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>ID: {id}</div>
        </div>
        <div style={{ flex: 1 }} />
        
        <div style={{ display: 'flex', gap: 12 }}>
          {isGenerating ? (
            <div className="badge running" style={{ padding: '8px 16px', fontSize: '0.9rem' }}>
              <RefreshCw size={16} className="spin" style={{marginRight: 8}} /> Generating...
            </div>
          ) : (
            <button className="btn-primary" onClick={handleGenerate} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Play size={16} /> {normalizedCompleted.length > 0 ? 'Resume Generation' : 'Start Generation'}
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 24, flex: 1, minHeight: 0 }}>
        {/* Sidebar Nav */}
        <div style={{ width: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <NavButton active={activeTab === 'pipeline'} onClick={() => setActiveTab('pipeline')} icon={<LayoutDashboard size={18}/>} label="Pipeline" />
          <NavButton active={activeTab === 'video'} onClick={() => setActiveTab('video')} icon={<PlayCircle size={18}/>} label="Video Preview" />
          <NavButton active={activeTab === 'subtitles'} onClick={() => setActiveTab('subtitles')} icon={<FileText size={18}/>} label="Subtitles" />
          <NavButton active={activeTab === 'thumbnail'} onClick={() => setActiveTab('thumbnail')} icon={<ImageIcon size={18}/>} label="Thumbnail" />
          <NavButton active={activeTab === 'seo'} onClick={() => setActiveTab('seo')} icon={<LayoutDashboard size={18}/>} label="SEO Metadata" />
          <NavButton active={activeTab === 'publish'} onClick={() => setActiveTab('publish')} icon={<UploadCloud size={18}/>} label="Publishing" />
        </div>

        {/* Main Content Area */}
        <div className="card" style={{ flex: 1, overflowY: 'auto' }}>
          {activeTab === 'pipeline' && (
            <PipelineVisualizer stages={STAGES} completedStages={normalizedCompleted} currentStage={legacyToNewStageMap[status?.stage] || status?.stage?.toUpperCase()} status={status?.status} error={status?.error} />
          )}
          {activeTab === 'video' && <VideoPreview projectId={id} completedStages={completedStages} />}
          {activeTab === 'subtitles' && <SubtitlePreview projectId={id} completedStages={completedStages} />}
          {activeTab === 'thumbnail' && <ThumbnailPreview projectId={id} completedStages={completedStages} />}
          {activeTab === 'seo' && <SeoEditor projectId={id} initialData={project.seo} />}
          {activeTab === 'publish' && <PublishingCenter projectId={id} project={project} />}
        </div>
      </div>
    </div>
  );
}

// Subcomponents

function NavButton({ active, onClick, icon, label }) {
  return (
    <button 
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px',
        background: active ? 'var(--bg-elevated)' : 'transparent',
        color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
        borderRadius: 'var(--radius-md)',
        fontWeight: active ? 600 : 400,
        textAlign: 'left',
        transition: 'all 0.2s'
      }}>
      {icon} {label}
    </button>
  );
}

function PipelineVisualizer({ stages, completedStages, currentStage, status, error }) {
  return (
    <div>
      <h3 style={{ marginBottom: 24 }}>Generation Pipeline</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {stages.map((stage, idx) => {
          const isCompleted = completedStages.includes(stage) || stage === 'DONE' && completedStages.includes('SEO');
          const isCurrent = currentStage === stage && status === 'RUNNING';
          const isFailed = currentStage === stage && status === 'FAILED';

          return (
            <div key={stage} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {isCompleted ? <CheckCircle color="var(--success)" size={24} /> : 
                 isFailed ? <AlertCircle color="var(--error)" size={24} /> :
                 isCurrent ? <RefreshCw color="var(--accent-primary)" size={24} className="spin" /> : 
                 <Circle color="var(--border-subtle)" size={24} />}
                
                {idx < stages.length - 1 && (
                  <div style={{ position: 'absolute', top: 24, bottom: -16, width: 2, background: isCompleted ? 'var(--success)' : 'var(--border-subtle)', left: '50%', transform: 'translateX(-50%)', zIndex: 0 }} />
                )}
              </div>
              <div>
                <div style={{ fontWeight: 500, color: isCompleted || isCurrent ? 'var(--text-primary)' : 'var(--text-muted)' }}>{stage}</div>
                {isFailed && <div style={{ fontSize: '0.85rem', color: 'var(--error)' }}>{error || 'Stage Failed'}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

