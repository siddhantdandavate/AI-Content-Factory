import React, { useState } from 'react';
import { Save, RotateCcw } from 'lucide-react';

export default function SeoEditor({ projectId, initialData }) {
  const [data, setData] = useState(initialData || {});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  if (!initialData || Object.keys(initialData).length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        SEO Metadata is not available yet. Please complete the SEO generation stage.
      </div>
    );
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setData(prev => ({ ...prev, [name]: value }));
  };

  const handleArrayChange = (e, field) => {
    const arr = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
    setData(prev => ({ ...prev, [field]: arr }));
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch(`/api/projects/${projectId}/seo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (json.success) {
        setData(json.data);
        setMessage('Successfully saved SEO metadata.');
      } else {
        setMessage('Failed to save: ' + (json.error || 'Unknown error'));
      }
    } catch (e) {
      setMessage('Error saving SEO metadata.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setData(initialData);
    setMessage('');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h3 style={{ margin: 0 }}>SEO Editor</h3>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="btn-secondary" onClick={handleReset} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <RotateCcw size={16} /> Reset
          </button>
          <button className="btn-primary" onClick={handleSave} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {message && (
        <div style={{ padding: 12, marginBottom: 16, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
          {message}
        </div>
      )}

      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Primary Title (max 100 chars)</label>
          <input 
            type="text" 
            name="primaryTitle" 
            value={data.primaryTitle || ''} 
            onChange={handleChange} 
            style={{ width: '100%' }} 
            maxLength={100}
          />
        </div>
        
        <div>
          <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Short Description (max 160 chars)</label>
          <textarea 
            name="shortDescription" 
            value={data.shortDescription || ''} 
            onChange={handleChange} 
            style={{ width: '100%', minHeight: 60 }} 
            maxLength={160}
          />
        </div>

        <div>
          <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Full Description</label>
          <textarea 
            name="description" 
            value={data.description || ''} 
            onChange={handleChange} 
            style={{ width: '100%', minHeight: 150 }} 
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Keywords (comma separated)</label>
            <input 
              type="text" 
              value={(data.keywords || []).join(', ')} 
              onChange={(e) => handleArrayChange(e, 'keywords')} 
              style={{ width: '100%' }} 
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Hashtags (comma separated)</label>
            <input 
              type="text" 
              value={(data.hashtags || []).join(', ')} 
              onChange={(e) => handleArrayChange(e, 'hashtags')} 
              style={{ width: '100%' }} 
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Category</label>
            <input 
              type="text" 
              name="category" 
              value={data.category || ''} 
              onChange={handleChange} 
              style={{ width: '100%' }} 
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>SEO Score (backend generated)</label>
            <input 
              type="text" 
              value={data.seoScore || 0} 
              disabled
              style={{ width: '100%', opacity: 0.7 }} 
            />
          </div>
        </div>
      </div>
    </div>
  );
}
