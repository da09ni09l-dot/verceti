import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveRole, deleteRole, assignRole, unassignRole, setMainAdmin } from "./actions";
type Role = { id:string; name:string; description:string; permissions:Record<string,string> };
type Member = { id:string; nickname:string; is_banned:boolean };
type Assignment = { user_id:string; role_id:string };
const levels = [["none","Немає доступу"],["view","Перегляд"],["edit","Створення та редагування"],["manage","Повне керування"]] as const;
export default async function RadagovRolesPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
 const supabase=await createClient(); const {data:{user}}=await supabase.auth.getUser(); if(!user) redirect("/login");
 const {data:allowed}=await supabase.rpc("radagov_can_manage_roles"); if(!allowed) redirect("/");
 const params=await searchParams;
 const [{data:rawRoles},{data:rawMembers},{data:rawAssignments},{data:settings}]=await Promise.all([
  supabase.rpc("radagov_list_custom_roles"),supabase.rpc("radagov_list_role_members"),supabase.rpc("radagov_list_role_assignments"),
  supabase.from("radagov_role_admin_settings").select("main_admin_id").eq("id",true).maybeSingle()
 ]);
 const roles=(Array.isArray(rawRoles)?rawRoles:[]) as Role[], members=(Array.isArray(rawMembers)?rawMembers:[]) as Member[], assignments=(Array.isArray(rawAssignments)?rawAssignments:[]) as Assignment[];
 const names=new Map(members.map(m=>[m.id,m.nickname])), roleNames=new Map(roles.map(r=>[r.id,r.name]));
 return <main className="login-wrap workspace-wrap"><section className="login-card workspace-card" style={{width:"100%",maxWidth:1120}}>
  <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div className="brand" style={{padding:0}}>RADAGOV<small>РОЛІ ТА ДОЗВОЛИ</small></div><Link className="btn secondary" href="/">← На портал</Link></div>
  <h1 style={{marginTop:24}}>Керування ролями RADAGOV</h1>
  <p className="muted">Ці ролі та дозволи належать окремо системі RADAGOV і не змінюють ролі Verceti.</p>
  {params.error && <p style={{color:"#ff8f9f"}}>Не вдалося виконати дію: {params.error==="role_in_use"?"спочатку зніми призначення цієї ролі":params.error}.</p>}
  {(params.saved||params.deleted||params.assigned||params.unassigned||params.main_admin_updated)&&<p style={{color:"#8ee6a5"}}>Зміни збережено.</p>}
  <section className="panel" style={{marginTop:18}}><h2>Головний адміністратор RADAGOV</h2>
   <p className="muted">Може керувати ролями та призначеннями RADAGOV. Цей статус не надає автоматичного доступу до документів — доступ визначається окремою роллю.</p>
   <form action={setMainAdmin} style={{display:"flex",gap:10,flexWrap:"wrap"}}>
    <select name="user_id" required defaultValue={settings?.main_admin_id??""} style={{flex:"1 1 240px"}}><option value="" disabled>Обери активний профіль</option>{members.filter(m=>!m.is_banned).map(m=><option key={m.id} value={m.id}>{m.nickname}</option>)}</select>
    <button className="btn" type="submit">Зберегти</button>
   </form>
   <p className="muted" style={{fontSize:12}}>Поточний: {members.find(m=>m.id===settings?.main_admin_id)?.nickname??"Не призначений"}</p>
  </section>
  <section className="panel" style={{marginTop:18}}><h2>Створити роль RADAGOV</h2><form action={saveRole}>
   <label>Назва</label><input name="name" required minLength={2} maxLength={48}/>
   <label style={{display:"block",marginTop:10}}>Опис</label><input name="description" maxLength={240}/>
   <label style={{display:"block",marginTop:10}}>Документообіг</label><select name="documents" defaultValue="none" style={{width:"100%"}}>{levels.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
   <button className="btn" style={{marginTop:14}}>Створити роль</button>
  </form></section>
  <h2 style={{marginTop:24}}>Наявні ролі ({roles.length})</h2>
  {roles.map(role=><section className="panel" key={role.id} style={{marginTop:12}}><form action={saveRole}>
   <input type="hidden" name="role_id" value={role.id}/><label>Назва</label><input name="name" defaultValue={role.name} required minLength={2} maxLength={48}/>
   <label style={{display:"block",marginTop:10}}>Опис</label><input name="description" defaultValue={role.description} maxLength={240}/>
   <label style={{display:"block",marginTop:10}}>Документообіг</label><select name="documents" defaultValue={role.permissions?.documents??"none"} style={{width:"100%"}}>{levels.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
   <button className="btn" style={{marginTop:14}}>Зберегти</button>
  </form><p className="muted" style={{fontSize:12}}>Призначень: {assignments.filter(a=>a.role_id===role.id).length}</p>
   <form action={deleteRole} style={{display:"flex",gap:8,flexWrap:"wrap"}}><input type="hidden" name="role_id" value={role.id}/><input name="confirmation" placeholder="DELETE" required pattern="DELETE"/><button className="btn secondary" type="submit" disabled={assignments.some(a=>a.role_id===role.id)}>Видалити</button></form>
  </section>)}
  <section className="panel" style={{marginTop:20}}><h2>Призначити роль учаснику</h2><form action={assignRole} style={{display:"flex",gap:10,flexWrap:"wrap"}}>
   <select name="user_id" required defaultValue="" style={{flex:"1 1 220px"}}><option value="" disabled>Учасник</option>{members.filter(m=>!m.is_banned).map(m=><option key={m.id} value={m.id}>{m.nickname}</option>)}</select>
   <select name="role_id" required defaultValue="" style={{flex:"1 1 220px"}}><option value="" disabled>Роль RADAGOV</option>{roles.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><button className="btn">Призначити</button>
  </form><h3 style={{marginTop:20}}>Поточні призначення</h3>{assignments.map((a,i)=><div className="member-row" key={a.user_id+a.role_id+i} style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><span style={{flex:"1 1 220px"}}>{names.get(a.user_id)??"Учасник"} · {roleNames.get(a.role_id)??"Роль"}</span><form action={unassignRole}><input type="hidden" name="user_id" value={a.user_id}/><input type="hidden" name="role_id" value={a.role_id}/><button className="btn secondary">Зняти роль</button></form></div>)}</section>
 </section></main>;
}
