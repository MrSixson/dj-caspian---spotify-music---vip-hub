import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Megaphone, Send, Trash2, RefreshCw, X } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../lib/supabase';

type Announcement = {
  id: string; title: string; body: string; target: 'all' | 'web' | 'android';
  severity: 'info' | 'success' | 'warning' | 'urgent'; is_published: boolean;
  starts_at: string; expires_at: string | null; published_at: string | null;
};

const SEEN_KEY = 'dj-caspian-seen-announcements-v1';
function readSeen(): string[] {
  try { const value = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return Array.isArray(value) ? value.filter((x) => typeof x === 'string') : []; }
  catch { return []; }
}
const platformTarget = (): 'web' | 'android' => Capacitor.getPlatform() === 'android' ? 'android' : 'web';

export function AnnouncementCenter() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [seen, setSeen] = useState<string[]>(readSeen);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const now = new Date().toISOString();
      const { data, error } = await supabase.from('announcements')
        .select('id,title,body,target,severity,is_published,starts_at,expires_at,published_at')
        .eq('is_published', true).lte('starts_at', now)
        .or('expires_at.is.null,expires_at.gt.' + now)
        .order('published_at', { ascending: false }).limit(20);
      if (!alive) return;
      if (error) { console.warn('[DJ Caspian] Announcement sync failed:', error.message); return; }
      const target = platformTarget();
      setItems((data || []).filter((item: Announcement) => item.target === 'all' || item.target === target) as Announcement[]);
    };
    void load();
    const channel = supabase.channel('dj-caspian-announcements-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, () => { void load(); })
      .subscribe();
    const onFocus = () => { if (document.visibilityState === 'visible') void load(); };
    const interval = window.setInterval(() => { void load(); }, 60_000);
    window.addEventListener('dj-caspian-refresh-live-data', onFocus);
    window.addEventListener('online', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => { alive = false; window.clearInterval(interval); window.removeEventListener('dj-caspian-refresh-live-data', onFocus); window.removeEventListener('online', onFocus); document.removeEventListener('visibilitychange', onFocus); void supabase.removeChannel(channel); };
  }, []);
  const pending = useMemo(() => items.filter((item) => !seen.includes(item.id)), [items, seen]);
  const current = pending[index] || pending[0];
  const dismiss = () => {
    if (!current) return;
    const next = [...new Set([...seen, current.id])];
    setSeen(next);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch {}
    setIndex(0);
  };
  if (!current) return null;
  const accent = current.severity === 'urgent' || current.severity === 'warning' ? 'border-amber-400/50' : 'border-[#d6b45c]/40';
  return <div className="fixed z-[95] top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-[min(440px,calc(100vw-2rem))]" dir="rtl" role="status">
    <section className={`rounded-2xl border ${accent} bg-[#101722]/[.98] p-4 text-white shadow-2xl backdrop-blur-xl`}>
      <div className="flex items-center gap-2 text-[#e5c878]"><Megaphone className="h-5 w-5"/><strong className="text-sm">اطلاعیه DJ CASPIAN</strong><button onClick={dismiss} className="mr-auto text-neutral-400 hover:text-white" aria-label="بستن"><X className="h-4 w-4"/></button></div>
      <h2 className="mt-3 text-base font-black">{current.title}</h2>
      <p className="mt-2 whitespace-pre-line text-sm leading-7 text-neutral-300">{current.body}</p>
      <div className="mt-3 flex items-center justify-between"><span className="text-[10px] text-neutral-500">{new Date(current.published_at || current.starts_at).toLocaleString('fa-IR')}</span><button onClick={dismiss} className="rounded-lg bg-[#d6b45c] px-4 py-2 text-xs font-black text-black">متوجه شدم</button></div>
    </section>
  </div>;
}

export function AnnouncementAdmin({ onShowToast }: { onShowToast: (text: string, type?: 'success' | 'error' | 'info') => void }) {
  const [items, setItems] = useState<Announcement[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [target, setTarget] = useState<'all' | 'web' | 'android'>('all');
  const [severity, setSeverity] = useState<'info' | 'success' | 'warning' | 'urgent'>('info');
  const [schedule, setSchedule] = useState('');
  const [expires, setExpires] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const { data, error } = await supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) { onShowToast('خواندن اطلاعیه‌ها ناموفق بود: ' + error.message, 'error'); return; }
    setItems((data || []) as Announcement[]);
  };
  useEffect(() => { void load(); }, []);
  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || title.trim().length < 2 || body.trim().length < 2) return;
    setBusy(true);
    const startsAt = schedule ? new Date(schedule).toISOString() : new Date().toISOString();
    const expiresAt = expires ? new Date(expires).toISOString() : null;
    if (expiresAt && expiresAt <= startsAt) { onShowToast('زمان پایان باید بعد از زمان شروع باشد.', 'error'); setBusy(false); return; }
    const { error } = await supabase.from('announcements').insert({
      title: title.trim(), body: body.trim(), target, severity, is_published: true,
      starts_at: startsAt, expires_at: expiresAt, published_at: new Date().toISOString()
    });
    setBusy(false);
    if (error) { onShowToast('انتشار اطلاعیه ناموفق بود: ' + error.message, 'error'); return; }
    setTitle(''); setBody(''); setSchedule(''); setExpires('');
    onShowToast('اطلاعیه در Supabase منتشر شد و کلاینت‌های آنلاین آن را دریافت می‌کنند.', 'success');
    if (!schedule || new Date(schedule).getTime() <= Date.now()) {
      const { error: pushError } = await supabase.functions.invoke('send-push-notification', {
        body: { title: title.trim(), body: body.trim().slice(0, 300), url: '/' },
      });
      if (pushError) console.warn('[DJ Caspian] Announcement push was not sent:', pushError.message);
    }
    await load();
  };
  const toggle = async (item: Announcement) => {
    const { error } = await supabase.from('announcements').update({ is_published: !item.is_published, published_at: !item.is_published ? new Date().toISOString() : item.published_at }).eq('id', item.id);
    if (error) { onShowToast('تغییر وضعیت اطلاعیه ناموفق بود: ' + error.message, 'error'); return; }
    await load();
  };
  const remove = async (id: string) => {
    if (!window.confirm('این اطلاعیه برای همیشه حذف شود؟')) return;
    const { error } = await supabase.from('announcements').delete().eq('id', id);
    if (error) { onShowToast('حذف اطلاعیه ناموفق بود: ' + error.message, 'error'); return; }
    await load();
  };
  return <div className="space-y-5" dir="rtl">
    <section className="rounded-3xl border border-[#d6b45c]/25 bg-[#101722] p-5 sm:p-7 space-y-4">
      <div className="flex items-center gap-2 text-[#e5c878]"><Bell/><h3 className="text-lg font-black text-white">مرکز اطلاعیه زنده</h3></div>
      <p className="text-xs leading-6 text-neutral-400">اطلاعیه‌ها از Supabase دریافت می‌شوند؛ بدون انتشار APK یا build جدید برای کاربران آنلاین نمایش داده می‌شوند.</p>
      <form onSubmit={publish} className="space-y-3">
        <input required minLength={2} maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="عنوان اطلاعیه" className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-white"/>
        <textarea required minLength={2} maxLength={3000} rows={4} value={body} onChange={e=>setBody(e.target.value)} placeholder="متن اطلاعیه..." className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-white"/>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs text-neutral-300">مخاطب<select value={target} onChange={e=>setTarget(e.target.value as typeof target)} className="mt-1 w-full rounded-xl bg-black/40 p-3 text-sm"><option value="all">سایت و اپ</option><option value="web">فقط سایت</option><option value="android">فقط اندروید</option></select></label>
          <label className="text-xs text-neutral-300">نوع اطلاعیه<select value={severity} onChange={e=>setSeverity(e.target.value as typeof severity)} className="mt-1 w-full rounded-xl bg-black/40 p-3 text-sm"><option value="info">اطلاع‌رسانی</option><option value="success">خبر خوب</option><option value="warning">هشدار</option><option value="urgent">ضروری</option></select></label>
          <label className="text-xs text-neutral-300">زمان شروع (اختیاری)<input type="datetime-local" value={schedule} onChange={e=>setSchedule(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 p-3 text-sm"/></label>
          <label className="text-xs text-neutral-300">زمان پایان (اختیاری)<input type="datetime-local" value={expires} onChange={e=>setExpires(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 p-3 text-sm"/></label>
        </div>
        <button disabled={busy} className="flex items-center gap-2 rounded-xl bg-[#d6b45c] px-5 py-3 text-sm font-black text-black disabled:opacity-50"><Send className="h-4 w-4"/>{busy ? 'در حال انتشار...' : 'انتشار زنده اطلاعیه'}</button>
      </form>
    </section>
    <section className="space-y-3"><div className="flex items-center justify-between"><h4 className="font-bold">اطلاعیه‌های اخیر</h4><button onClick={()=>void load()} className="text-neutral-400"><RefreshCw className="h-4 w-4"/></button></div>
      {items.length === 0 ? <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-neutral-500">هنوز اطلاعیه‌ای ثبت نشده است.</p> : items.map(item=><article key={item.id} className="rounded-2xl border border-white/10 bg-black/20 p-4"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{item.title}</strong><span className="rounded-full bg-white/10 px-2 py-1 text-[10px]">{item.target === 'all' ? 'سایت + اپ' : item.target === 'web' ? 'سایت' : 'اندروید'}</span><span className="mr-auto text-[10px] text-neutral-500">{item.is_published ? 'منتشر شده' : 'پیش‌نویس'}</span></div><p className="mt-2 whitespace-pre-line text-xs leading-6 text-neutral-400">{item.body}</p><div className="mt-3 flex gap-2"><button onClick={()=>void toggle(item)} className="rounded-lg border border-white/10 px-3 py-2 text-xs">{item.is_published ? 'توقف انتشار' : 'انتشار'}</button><button onClick={()=>void remove(item.id)} className="rounded-lg border border-red-500/20 px-3 py-2 text-xs text-red-300"><Trash2 className="inline h-3 w-3 ml-1"/>حذف</button></div></article>)}
    </section>
  </div>;
}
