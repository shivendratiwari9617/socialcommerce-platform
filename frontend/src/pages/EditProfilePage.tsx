import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../api';
import { useAuthStore } from '../store/auth.store';
import toast from 'react-hot-toast';
import { Camera, Loader2, Lock, Globe, ArrowLeft } from 'lucide-react';

const PROFILE_TYPES = [
  { value: 'personal', label: 'Personal' },
  { value: 'creator', label: 'Creator' },
  { value: 'business', label: 'Business' },
];

export default function EditProfilePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setUser = useAuthStore(s => s.setUser);
  const avatarRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    username: '', displayName: '', firstName: '', lastName: '', bio: '',
    location: '', websiteUrl: '', phone: '', dateOfBirth: '', profileType: 'personal',
    isPrivate: false,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  const { data: me, isLoading } = useQuery({
    queryKey: ['users', 'me'],
    queryFn: () => usersApi.me(),
    select: (res) => res.data.data ?? res.data,
  });

  useEffect(() => {
    if (!me) return;
    setForm({
      username: me.username ?? '',
      displayName: me.displayName ?? '',
      firstName: me.firstName ?? '',
      lastName: me.lastName ?? '',
      bio: me.bio ?? '',
      location: me.location ?? '',
      websiteUrl: me.websiteUrl ?? '',
      phone: me.phone ?? '',
      dateOfBirth: me.dateOfBirth ? String(me.dateOfBirth).slice(0, 10) : '',
      profileType: me.profileType ?? 'personal',
      isPrivate: !!me.isPrivate,
    });
  }, [me]);

  const updateField = (key: string, value: any) => setForm(f => ({ ...f, [key]: value }));

  const handleSave = async () => {
    if (!me) return;
    setSaving(true);
    try {
      const payload: any = { ...form };
      if (!payload.websiteUrl) delete payload.websiteUrl;
      if (!payload.phone) delete payload.phone;
      if (!payload.dateOfBirth) delete payload.dateOfBirth;
      const res = await usersApi.update(me.id, payload);
      const updated = res.data.data ?? res.data;
      setUser(updated);
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['user'] });
      toast.success('Profile updated!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (file: File | null) => {
    if (!file || !me) return;
    setUploadingAvatar(true);
    try {
      const res = await usersApi.uploadAvatar(me.id, file);
      const updated = res.data.data ?? res.data;
      setUser(updated);
      qc.invalidateQueries({ queryKey: ['users', 'me'] });
      toast.success('Avatar updated!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to upload avatar');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCoverChange = async (file: File | null) => {
    if (!file || !me) return;
    setUploadingCover(true);
    try {
      const res = await usersApi.uploadCover(me.id, file);
      const updated = res.data.data ?? res.data;
      setUser(updated);
      qc.invalidateQueries({ queryKey: ['users', 'me'] });
      toast.success('Cover photo updated!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to upload cover photo');
    } finally {
      setUploadingCover(false);
    }
  };

  if (isLoading || !me) {
    return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={32} /></div>;
  }

  return (
    <div className="max-w-2xl mx-auto py-6 px-4 pb-16">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-700"><ArrowLeft size={20} /></button>
        <h1 className="text-2xl font-bold">Edit profile</h1>
      </div>

      {/* Cover + avatar */}
      <div className="card overflow-hidden mb-6">
        <div className="h-36 bg-gradient-to-r from-brand-400 to-purple-400 relative group">
          {me.coverUrl && <img src={me.coverUrl} alt="" className="w-full h-full object-cover" />}
          <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={e => handleCoverChange(e.target.files?.[0] || null)} />
          <button
            onClick={() => coverRef.current?.click()}
            disabled={uploadingCover}
            className="absolute inset-0 flex items-center justify-center bg-black/0 hover:bg-black/30 transition-colors text-white opacity-0 group-hover:opacity-100"
          >
            {uploadingCover ? <Loader2 className="animate-spin" size={24} /> : <Camera size={24} />}
          </button>
        </div>
        <div className="px-6 pb-6">
          <div className="-mt-10 relative w-20 h-20 group">
            <div className="w-20 h-20 rounded-full border-4 border-white bg-brand-100 flex items-center justify-center overflow-hidden">
              {me.avatarUrl
                ? <img src={me.avatarUrl} alt="" className="w-full h-full object-cover" />
                : <span className="text-2xl font-bold text-brand-600">{me.displayName?.[0]}</span>}
            </div>
            <input ref={avatarRef} type="file" accept="image/*" className="hidden" onChange={e => handleAvatarChange(e.target.files?.[0] || null)} />
            <button
              onClick={() => avatarRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute inset-0 rounded-full flex items-center justify-center bg-black/0 hover:bg-black/40 transition-colors text-white opacity-0 group-hover:opacity-100"
            >
              {uploadingAvatar ? <Loader2 className="animate-spin" size={18} /> : <Camera size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* Basic info */}
      <div className="card p-6 space-y-4 mb-6">
        <h2 className="font-semibold text-gray-900">Basic information</h2>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">First name</label>
            <input className="input" value={form.firstName} onChange={e => updateField('firstName', e.target.value)} maxLength={128} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Last name</label>
            <input className="input" value={form.lastName} onChange={e => updateField('lastName', e.target.value)} maxLength={128} />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-gray-500 mb-1 block">Display name</label>
          <input className="input" value={form.displayName} onChange={e => updateField('displayName', e.target.value)} maxLength={128} />
        </div>

        <div>
          <label className="text-xs font-medium text-gray-500 mb-1 block">Username</label>
          <input className="input" value={form.username} onChange={e => updateField('username', e.target.value.toLowerCase())} maxLength={64} />
        </div>

        <div>
          <label className="text-xs font-medium text-gray-500 mb-1 block">Bio</label>
          <textarea className="input resize-none" rows={3} value={form.bio} onChange={e => updateField('bio', e.target.value)} maxLength={500} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Location</label>
            <input className="input" value={form.location} onChange={e => updateField('location', e.target.value)} maxLength={128} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Website</label>
            <input className="input" placeholder="https://…" value={form.websiteUrl} onChange={e => updateField('websiteUrl', e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Phone</label>
            <input className="input" placeholder="+1234567890" value={form.phone} onChange={e => updateField('phone', e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Date of birth</label>
            <input className="input" type="date" value={form.dateOfBirth} onChange={e => updateField('dateOfBirth', e.target.value)} />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-gray-500 mb-1 block">Account type</label>
          <select className="input" value={form.profileType} onChange={e => updateField('profileType', e.target.value)}>
            {PROFILE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
      </div>

      {/* Privacy */}
      <div className="card p-6 mb-6">
        <h2 className="font-semibold text-gray-900 mb-3">Privacy</h2>
        <div className="flex items-start gap-3">
          <button
            onClick={() => updateField('isPrivate', false)}
            className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${!form.isPrivate ? 'border-brand-500 bg-brand-50' : 'border-gray-200'}`}
          >
            <Globe size={22} className={!form.isPrivate ? 'text-brand-600' : 'text-gray-400'} />
            <span className="font-medium text-sm">Public</span>
            <span className="text-xs text-gray-500 text-center">Anyone can see your profile and posts</span>
          </button>
          <button
            onClick={() => updateField('isPrivate', true)}
            className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${form.isPrivate ? 'border-brand-500 bg-brand-50' : 'border-gray-200'}`}
          >
            <Lock size={22} className={form.isPrivate ? 'text-brand-600' : 'text-gray-400'} />
            <span className="font-medium text-sm">Private</span>
            <span className="text-xs text-gray-500 text-center">Only accepted connections can see your posts</span>
          </button>
        </div>
        {form.isPrivate && (
          <p className="text-xs text-gray-500 mt-3">
            New followers will need your approval before they can see your posts and stories. You'll need to approve each follow request from Settings → Follow requests.
          </p>
        )}
      </div>

      <button onClick={handleSave} disabled={saving} className="btn-primary w-full">
        {saving ? 'Saving…' : 'Save changes'}
      </button>
    </div>
  );
}
