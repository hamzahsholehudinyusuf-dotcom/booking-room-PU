import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { LayoutDashboard, CalendarDays, DoorOpen, ClipboardList, ShieldCheck, LogOut, Building2, Users, Clock3, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';

const fmt = (v) => new Date(v).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
const localInput = (d) => { const x = new Date(d.getTime() - d.getTimezoneOffset()*60000); return x.toISOString().slice(0,16); };

export default function App() {
  const [session,setSession] = useState(null), [profile,setProfile] = useState(null), [rooms,setRooms] = useState([]), [bookings,setBookings] = useState([]), [ownBookings,setOwnBookings] = useState([]);
  const [email,setEmail] = useState(''), [password,setPassword] = useState(''), [error,setError] = useState(''), [notice,setNotice] = useState(''), [loading,setLoading] = useState(false);
  const [page,setPage] = useState('overview');
  const [form,setForm] = useState({date:localInput(new Date(Date.now()+3600000)).slice(0,10), start:'10:00', end:'11:00', attendees:10, purpose:'Group discussion', preferred_room_id:''});

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>setSession(s));
    return ()=>subscription.unsubscribe();
  },[]);

  useEffect(() => { if (session?.user) loadData(); else { setProfile(null); setRooms([]); setBookings([]); } },[session]);
  async function loadData(){
    const {data:p,error:pe}=await supabase.from('profiles').select('id,email,full_name,role').eq('id',session.user.id).single();
    if(pe){setError(pe.message);return;} setProfile(p);
    if(p.role==='admin'){const {data:ab,error:ae}=await supabase.from('booking_requests').select('*, profiles!booking_requests_requester_id_fkey(email,full_name), rooms(name)').order('starts_at',{ascending:false}).limit(300);if(ae){setError(ae.message);return;}setAdminBookings((ab||[]).map(x=>({...x,room_name:x.rooms?.name,requester_email:x.profiles?.email})));} else {setAdminBookings([]);}
    const [{data:r,error:re},{data:b,error:be},{data:mine,error:me}]=await Promise.all([
      supabase.from('rooms').select('*').eq('is_active',true).order('capacity'),
      supabase.from('booking_calendar').select('*').order('starts_at',{ascending:false}).limit(150),
      supabase.from('booking_requests').select('*, rooms(name)').eq('requester_id',session.user.id).order('starts_at',{ascending:false})
    ]);
    if(re||be||me){setError(re?.message||be?.message||me?.message);return;} setRooms(r||[]); setBookings(b||[]); setOwnBookings(mine||[]);
  }
  useEffect(()=>{
    if(!session||!supabase)return;
    const ch=supabase.channel('room-booking-live').on('postgres_changes',{event:'*',schema:'public',table:'booking_requests'},()=>loadData()).on('postgres_changes',{event:'*',schema:'public',table:'rooms'},()=>loadData()).subscribe();
    return()=>{supabase.removeChannel(ch)};
  },[session,profile?.id]);

  async function login(e){e.preventDefault();setError('');setLoading(true);
    const normalized=email.trim().toLowerCase();
    if(!normalized.endsWith('@president.ac.id')){setError('Gunakan akun kampus dengan domain @president.ac.id.');setLoading(false);return;}
    const {error}=await supabase.auth.signInWithPassword({email:normalized,password});
    if(error)setError(error.message);setLoading(false);
  }
  async function logout(){await supabase.auth.signOut();setProfile(null);setPage('overview');}
  async function submitBooking(e){e.preventDefault();setError('');setNotice('');
    const starts=new Date(`${form.date}T${form.start}:00+07:00`), ends=new Date(`${form.date}T${form.end}:00+07:00`);
    if(!(ends>starts)){setError('Waktu selesai harus setelah waktu mulai.');return;}
    if(starts<=new Date()){setError('Pilih waktu booking di masa mendatang.');return;}
    const {data,error}=await supabase.rpc('method_c_create_booking',{p_starts_at:starts.toISOString(),p_ends_at:ends.toISOString(),p_attendees:Number(form.attendees),p_purpose:form.purpose,p_preferred_room_id:form.preferred_room_id||null});
    if(error){setError(error.message);return;}
    setNotice(data?.message||'Permintaan booking berhasil dikirim.');await loadData();
  }
  async function decide(id,decision){setError('');const {error}=await supabase.rpc('admin_decide_booking',{p_booking_id:id,p_decision:decision});if(error)setError(error.message);else{setNotice(`Booking ${decision==='approved'?'disetujui':'ditolak'}.`);loadData();}}
  async function checkIn(id){setError('');const {error}=await supabase.rpc('check_in_booking',{p_booking_id:id});if(error)setError(error.message);else{setNotice('Check-in berhasil.');loadData();}}

  const isAdmin=profile?.role==='admin';
  const myBookings=ownBookings;
  const [adminBookings,setAdminBookings]=useState([]);
  const pending=adminBookings.filter(b=>b.status==='pending');
  if(!supabase)return <main className="login-wrap"><section className="login-card"><h1>President University</h1><p>Room Booking System</p><p className="error">Konfigurasi Supabase belum tersedia. Salin .env.example menjadi .env lalu isi URL dan publishable/anon key Supabase.</p></section></main>;
  if(!session)return <main className="login-wrap"><section className="login-card"><div className="brand-mark">PU</div><p className="eyebrow">PRESIDENT UNIVERSITY</p><h1>Room Booking System</h1><p className="muted">Sign in using your university-issued account.</p><form onSubmit={login} className="stack"><label>Campus email<input type="email" required placeholder="name@president.ac.id" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button disabled={loading}>{loading?'Signing in…':'Sign in'}</button></form>{error&&<p className="error">{error}</p>}<small>Only university-issued @president.ac.id accounts are accepted.</small></section></main>;

  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-mark">PU</div><b>PRESIDENT<br/>UNIVERSITY</b><small>ROOM BOOKING</small></div><nav>
    <button className={page==='overview'?'active':''} onClick={()=>setPage('overview')}><LayoutDashboard/> Overview</button>
    {!isAdmin&&<button className={page==='book'?'active':''} onClick={()=>setPage('book')}><DoorOpen/> Book a Room</button>}
    <button className={page==='bookings'?'active':''} onClick={()=>setPage('bookings')}><ClipboardList/> {isAdmin?'All Bookings':'My Bookings'}</button>
    <button className={page==='schedule'?'active':''} onClick={()=>setPage('schedule')}><CalendarDays/> Room Schedule</button>
    {isAdmin&&<button className={page==='approval'?'active':''} onClick={()=>setPage('approval')}><ShieldCheck/> Approval Queue</button>}
  </nav><div className="side-user"><b>{profile?.full_name||profile?.email}</b><small>{profile?.role||'student'}</small><button className="logout" onClick={logout}><LogOut size={16}/> Sign out</button></div></aside>
  <main className="main"><header className="topbar"><div><p className="eyebrow">PRESIDENT UNIVERSITY / ROOM BOOKING</p><h1>{isAdmin?'Administrator Portal':'Student Portal'}</h1></div><button className="secondary" onClick={loadData}><RefreshCw size={16}/> Refresh</button></header>
  {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
  {page==='overview'&&<><div className="welcome"><div><h2>Good day, {profile?.full_name||'Campus User'}.</h2><p>Manage campus spaces and view room availability.</p></div><span className="live"><i/> LIVE DATA</span></div><div className="stats"><Stat icon={<Building2/>} label="Active rooms" value={rooms.length}/><Stat icon={<CalendarDays/>} label="Visible bookings" value={bookings.filter(b=>['pending','approved','checked_in'].includes(b.status)).length}/><Stat icon={<Clock3/>} label="Pending approval" value={pending.length}/><Stat icon={<Users/>} label="My bookings" value={myBookings.length}/></div><section className="panel"><div className="panel-head"><div><h3>Campus room schedule</h3><p>Confirmed and pending room reservations visible to signed-in users.</p></div></div><BookingTable rows={bookings} rooms={rooms}/></section></>}
  {page==='book'&&!isAdmin&&<section className="panel"><h2>Request a room</h2><p className="muted">Method C will match your requirements to an available room.</p><form className="booking-form" onSubmit={submitBooking}><label>Date<input type="date" required value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label><label>Start time<input type="time" required value={form.start} onChange={e=>setForm({...form,start:e.target.value})}/></label><label>End time<input type="time" required value={form.end} onChange={e=>setForm({...form,end:e.target.value})}/></label><label>Number of attendees<input type="number" min="1" required value={form.attendees} onChange={e=>setForm({...form,attendees:e.target.value})}/></label><label className="wide">Purpose<select value={form.purpose} onChange={e=>setForm({...form,purpose:e.target.value})}><option>Group discussion</option><option>Class / academic activity</option><option>Project meeting</option><option>Seminar / presentation</option><option>Organization meeting</option><option>Workshop</option><option>Other</option></select></label><label className="wide">Preferred room (optional)<select value={form.preferred_room_id} onChange={e=>setForm({...form,preferred_room_id:e.target.value})}><option value="">Let Method C choose the best room</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name} — capacity {r.capacity}</option>)}</select></label><div className="wide"><button>Find room & submit request</button></div></form><p className="hint">A request is not confirmed until approved by an administrator. Pending requests temporarily block overlapping times to prevent double booking.</p></section>}
  {page==='bookings'&&<section className="panel"><h2>{isAdmin?'All booking requests':'My bookings'}</h2><BookingTable rows={isAdmin?adminBookings:myBookings.map(x=>({...x,room_name:x.rooms?.name}))} rooms={rooms} own={!isAdmin} onCheckIn={checkIn}/></section>}
  {page==='schedule'&&<section className="panel"><h2>Room schedule</h2><p className="muted">All users can see occupied room slots. Personal information is not shown.</p><BookingTable rows={bookings.filter(b=>['pending','approved','checked_in'].includes(b.status))} rooms={rooms}/></section>}
  {page==='approval'&&isAdmin&&<section className="panel"><h2>Approval queue</h2><p className="muted">Review pending room requests and make a decision.</p>{pending.map(b=><article className="approval" key={b.id}><div><b>{b.room_name||'Room not assigned'}</b><p>{b.requester_email||'Campus requester'} · {b.attendees} people · {b.purpose}</p><small>{fmt(b.starts_at)} – {fmt(b.ends_at)}</small></div><div className="actions"><button onClick={()=>decide(b.id,'approved')}><CheckCircle2 size={16}/> Approve</button><button className="danger" onClick={()=>decide(b.id,'rejected')}><XCircle size={16}/> Reject</button></div></article>)}{!pending.length&&<p className="empty">No pending requests.</p>}</section>}
  <footer>President University · Room Booking System · Times shown in WIB (UTC+7)</footer></main></div>;
}
function Stat({icon,label,value}){return <article className="stat"><div className="stat-icon">{icon}</div><div><small>{label}</small><strong>{value}</strong></div></article>}
function BookingTable({rows,rooms,own=false,onCheckIn}){const [filter,setFilter]=useState('all');const visible=rows.filter(b=>filter==='all'||b.status===filter);return <><div className="filters"><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="checked_in">Checked in</option><option value="cancelled">Cancelled</option><option value="rejected">Rejected</option><option value="completed">Completed</option></select></div><div className="table-wrap"><table><thead><tr><th>Room</th><th>Date & time</th><th>Purpose</th><th>Capacity</th><th>Status</th>{own&&<th>Action</th>}</tr></thead><tbody>{visible.map(b=><tr key={b.id}><td><b>{b.room_name||'Room pending'}</b></td><td>{fmt(b.starts_at)}<br/>to {fmt(b.ends_at)}</td><td>{b.purpose}</td><td>{b.attendees}</td><td><span className={'status '+b.status}>{b.status}</span></td>{own&&<td>{b.status==='approved'&&<button className="small" onClick={()=>onCheckIn(b.id)}>Check in</button>}</td>}</tr>)}</tbody></table></div>{!visible.length&&<p className="empty">No bookings to display.</p>}</>}
