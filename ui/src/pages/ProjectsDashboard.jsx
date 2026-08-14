import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Video, CheckCircle, Clock, AlertCircle } from 'lucide-react';

export default function ProjectsDashboard() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newTopic, setNewTopic] = useState('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchProjects();
  }, []);

  const fetchProjects = async () => {
    try {
      const res = await fetch('/api/projects');
      const json = await res.json();
      if (json.success) {
        setProjects(json.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    
    setCreating(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: newTopic })
      });
      const json = await res.json();
      if (json.success) {
        navigate(`/project/${json.projectId}`);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <div style={{padding: 24}}>Loading projects...</div>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h2>Projects</h2>
      </div>

      <div className="card" style={{ marginBottom: 32 }}>
        <h3 style={{ marginBottom: 16 }}>Create New Project</h3>
        <form onSubmit={handleCreateProject} style={{ display: 'flex', gap: 12 }}>
          <input 
            type="text" 
            placeholder="Enter a topic (e.g., The History of Rome)" 
            style={{ flex: 1 }}
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            disabled={creating}
          />
          <button type="submit" className="btn-primary" disabled={creating} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Plus size={18} /> {creating ? 'Creating...' : 'Create Project'}
          </button>
        </form>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 24 }}>
        {projects.map(p => (
          <div key={p.projectId} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ overflow: 'hidden' }}>
                <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.topic}
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{p.projectId}</span>
              </div>
            </div>
            
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                {p.completedStages.includes('SEO') || p.completedStages.includes('DONE') ? (
                  <span className="badge completed"><CheckCircle size={12} style={{marginRight: 4}}/> Ready</span>
                ) : p.completedStages.length > 0 ? (
                  <span className="badge running"><Clock size={12} style={{marginRight: 4}}/> In Progress</span>
                ) : (
                  <span className="badge idle"><AlertCircle size={12} style={{marginRight: 4}}/> Draft</span>
                )}
                
                {p.publishingStatus === 'PUBLISHED' && (
                  <span className="badge completed"><Video size={12} style={{marginRight: 4}}/> Published</span>
                )}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Stages completed: {p.completedStages.length}
              </div>
            </div>

            <Link to={`/project/${p.projectId}`} className="btn-secondary" style={{ textAlign: 'center', marginTop: 'auto' }}>
              Open Workspace
            </Link>
          </div>
        ))}
        {projects.length === 0 && (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            No projects found. Create one above to get started.
          </div>
        )}
      </div>
    </div>
  );
}
