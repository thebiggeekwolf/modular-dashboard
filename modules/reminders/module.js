(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const locale = ((params.get("lang") || document.documentElement.lang || navigator.language || "en").toLowerCase().startsWith("es")) ? "es" : "en";
  const strings = {
    en: {
      eyebrow:"YOUR TASKS", title:"Reminders", settings:"Settings", settingsTitle:"Connection settings", endpoint:"Cloudflare Worker API base URL", key:"API access key", saveSettings:"Save settings", testConnection:"Test connection", close:"Close", settingsHint:"The endpoint is saved on this device. The key stays in memory for this session and must be entered again after reopening the module.", disconnected:"Configure your API endpoint and key", refresh:"Refresh", reminder:"Reminder", reminderPlaceholder:"What do you need to remember?", due:"Due date (optional)", notes:"Notes (optional)", notesPlaceholder:"Additional details", add:"Add reminder", update:"Save changes", cancelEdit:"Cancel edit", list:"Your reminders", empty:"No reminders loaded yet.", footer:"Reminders are stored in your configured Cloudflare D1 database.", loading:"Connecting…", loaded:"Synced successfully", saved:"Endpoint saved. Testing connection…", saveFailed:"Could not save the endpoint to module storage.", invalidEndpoint:"Enter a valid HTTPS Worker base URL without a path, query, or fragment.", invalidResponse:"The API returned an invalid response.", dueDate:"Due", edit:"Edit", remove:"Delete", complete:"Completed", incomplete:"Mark complete", confirmDelete:"Delete this reminder?", noEndpoint:"Set the Worker API URL in Settings first.", noKey:"Enter the API access key in Settings first.", permissionDenied:"Network permission denied. Grant network:limited in dashboard permissions.", timeoutError:"The request timed out. Check the connection and try again.", networkFailure:"The HTTPS request failed. Check internet access and the Worker deployment.", unsupportedHttp:"Native HTTPS requests are available only in the Android app.", httpError:status=>status===401?"Access key rejected. Check the API key in Settings.":status===404?"API route not found. Check the Worker URL and deployment.":status===503?"The Worker or D1 database is not configured yet.":`Worker API returned HTTP ${status}.`, invalidJson:"The API returned invalid JSON.", required:"Enter a reminder title.", testSuccess:"Connection successful. Loading reminders…", count:n=>`${n} reminder${n===1?"":"s"}`
    },
    es: {
      eyebrow:"TUS TAREAS", title:"Recordatorios", settings:"Configuración", settingsTitle:"Configuración de conexión", endpoint:"URL base de la API de Cloudflare Worker", key:"Clave de acceso de la API", saveSettings:"Guardar configuración", testConnection:"Probar conexión", close:"Cerrar", settingsHint:"La URL se guarda en este dispositivo. La clave permanece en memoria durante esta sesión y tendrás que introducirla de nuevo al abrir el módulo.", disconnected:"Configura la URL de la API y la clave", refresh:"Actualizar", reminder:"Recordatorio", reminderPlaceholder:"¿Qué necesitas recordar?", due:"Fecha límite (opcional)", notes:"Notas (opcional)", notesPlaceholder:"Detalles adicionales", add:"Añadir recordatorio", update:"Guardar cambios", cancelEdit:"Cancelar edición", list:"Tus recordatorios", empty:"Todavía no se han cargado recordatorios.", footer:"Los recordatorios se guardan en la base de datos D1 de Cloudflare configurada.", loading:"Conectando…", loaded:"Sincronización correcta", saved:"URL guardada. Probando conexión…", saveFailed:"No se pudo guardar la URL en el almacenamiento del módulo.", invalidEndpoint:"Introduce una URL HTTPS válida del Worker sin ruta, consulta ni fragmento.", invalidResponse:"La API devolvió una respuesta no válida.", dueDate:"Fecha", edit:"Editar", remove:"Eliminar", complete:"Completado", incomplete:"Marcar como completado", confirmDelete:"¿Eliminar este recordatorio?", noEndpoint:"Primero configura la URL del Worker en Configuración.", noKey:"Primero introduce la clave de acceso en Configuración.", permissionDenied:"Permiso de red denegado. Concede network:limited en los permisos del panel.", timeoutError:"La solicitud agotó el tiempo de espera. Comprueba la conexión e inténtalo de nuevo.", networkFailure:"Falló la solicitud HTTPS. Comprueba internet y el despliegue del Worker.", unsupportedHttp:"Las solicitudes HTTPS nativas solo están disponibles en la aplicación Android.", httpError:status=>status===401?"La clave fue rechazada. Compruébala en Configuración.":status===404?"No se encontró la ruta de la API. Comprueba la URL y el despliegue.":status===503?"El Worker o la base de datos D1 todavía no están configurados.":`La API del Worker devolvió HTTP ${status}.`, invalidJson:"La API devolvió JSON no válido.", required:"Escribe el título del recordatorio.", testSuccess:"Conexión correcta. Cargando recordatorios…", count:n=>`${n} recordatorio${n===1?"":"s"}`
    }
  };
  const t = strings[locale], STORAGE_KEY = "settings:v1";
  const state = { reminders:[], endpoint:"", key:"", busy:false };
  const host = () => window.modularDashboard;
  function setStatus(message, kind="") { const el=$("sync-status"); el.textContent=message; el.className=`status ${kind}`.trim(); }
  function validDate(value) {
    if (typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
    const [y,m,d]=value.split("-").map(Number), date=new Date(Date.UTC(y,m-1,d));
    return date.getUTCFullYear()===y && date.getUTCMonth()===m-1 && date.getUTCDate()===d ? value : "";
  }
  function cleanReminder(v) {
    if (!v || typeof v!=="object" || typeof v.id!=="string" || typeof v.title!=="string") return null;
    return {id:v.id.slice(0,80),title:v.title.trim().slice(0,180),dueDate:validDate(v.dueDate||""),notes:typeof v.notes==="string"?v.notes.slice(0,1200):"",done:v.done===true,updatedAt:typeof v.updatedAt==="string"?v.updatedAt:""};
  }
  function validEndpoint(raw) {
    try { const u=new URL(raw); return u.protocol==="https:" && !!u.hostname && u.port==="" && !u.username && !u.password && !u.search && !u.hash && (u.pathname==="/"||u.pathname===""); }
    catch { return false; }
  }
  function endpointUrl(path) { return state.endpoint.replace(/\/$/,"")+path; }
  async function persistEndpoint() {
    try { await host().storage.set(STORAGE_KEY,{schemaVersion:1,endpoint:state.endpoint}); return true; }
    catch (error) { console.warn("Reminders settings storage failed",error&&error.code?error.code:"STORAGE_ERROR"); return false; }
  }
  async function loadConfig() {
    $("access-key").value="";
    try {
      const saved=await host().storage.get(STORAGE_KEY);
      if(saved&&saved.schemaVersion===1&&typeof saved.endpoint==="string"&&validEndpoint(saved.endpoint)) state.endpoint=saved.endpoint;
      $("endpoint").value=state.endpoint; $("settings").hidden=!state.endpoint;
      setStatus(state.endpoint?t.noKey:t.disconnected,state.endpoint?"error":"");
    } catch { $("settings").hidden=false; setStatus(t.saveFailed,"error"); }
  }
  function readKey() { state.key=$("access-key").value.trim(); }
  function getBridge() {
    if(!host()||!host().http||typeof host().http.request!=="function") throw Object.assign(new Error(t.unsupportedHttp),{code:"UNSUPPORTED_PLATFORM"});
    return host();
  }
  async function apiRequest(path,method="GET",body=undefined) {
    if(!state.endpoint) throw Object.assign(new Error(t.noEndpoint),{code:"NO_ENDPOINT"});
    if(!state.key) throw Object.assign(new Error(t.noKey),{code:"NO_KEY"});
    const options={url:endpointUrl(path),method,headers:{Accept:"application/json",Authorization:`Bearer ${state.key}`},timeoutMs:20000,responseType:"text"};
    if(body!==undefined){options.headers["Content-Type"]="application/json;charset=utf-8";options.body=JSON.stringify(body);}
    let response;
    try { response=await getBridge().http.request(options); }
    catch(error){if(error&&typeof error==="object"&&error.code)throw error;throw Object.assign(new Error("HTTPS request failed"),{code:"NETWORK_ERROR"});}
    let payload; try{payload=JSON.parse(response.body);}catch{throw Object.assign(new Error(t.invalidJson),{code:"INVALID_JSON",status:response.status});}
    if(!response.ok)throw Object.assign(new Error("Worker API HTTP error"),{code:"HTTP_ERROR",status:response.status});
    if(!payload||payload.ok!==true)throw Object.assign(new Error(t.invalidResponse),{code:"INVALID_RESPONSE"});
    return payload;
  }
  function errorMessage(error) {
    const code=error&&typeof error==="object"?String(error.code||""):"";
    if(code==="NO_ENDPOINT")return t.noEndpoint;if(code==="NO_KEY")return t.noKey;
    if(code==="PERMISSION_DENIED"||code==="NETWORK_PERMISSION_DENIED")return t.permissionDenied;
    if(code==="NETWORK_TIMEOUT")return t.timeoutError;if(code==="UNSUPPORTED_PLATFORM")return t.unsupportedHttp;
    if(code==="HTTP_ERROR")return t.httpError(Number(error.status)||0);if(code==="INVALID_JSON"||code==="INVALID_RESPONSE")return t.invalidResponse;
    return t.networkFailure;
  }
  async function testConnection() {
    if(state.busy)return false;
    const candidate=$("endpoint").value.trim();
    if(!validEndpoint(candidate)){setStatus(t.invalidEndpoint,"error");return false;}
    state.endpoint=candidate.replace(/\/$/,"");readKey();
    if(!state.key){setStatus(t.noKey,"error");$("settings").hidden=false;return false;}
    state.busy=true;$("test-connection").disabled=true;$("save-settings").disabled=true;setStatus("…");
    try{await apiRequest("/api/health");setStatus(t.testSuccess,"ok");return true;}
    catch(error){setStatus(errorMessage(error),"error");return false;}
    finally{state.busy=false;$("test-connection").disabled=false;$("save-settings").disabled=false;}
  }
  async function saveConfig() {
    const candidate=$("endpoint").value.trim();if(!validEndpoint(candidate)){setStatus(t.invalidEndpoint,"error");return;}
    state.endpoint=candidate.replace(/\/$/,"");readKey();
    if(!await persistEndpoint()){setStatus(t.saveFailed,"error");return;}
    $("settings").hidden=true;
    if(await testConnection())await loadReminders();
  }
  async function loadReminders() {
    if(state.busy)return false;state.busy=true;$("refresh").disabled=true;$("submit-reminder").disabled=true;setStatus("…");
    try{const payload=await apiRequest("/api/reminders");if(!Array.isArray(payload.reminders))throw Object.assign(new Error(t.invalidResponse),{code:"INVALID_RESPONSE"});const list=payload.reminders.map(cleanReminder);if(list.some(v=>!v))throw Object.assign(new Error(t.invalidResponse),{code:"INVALID_RESPONSE"});state.reminders=list;renderList();setStatus(t.loaded,"ok");return true;}
    catch(error){setStatus(errorMessage(error),"error");return false;}
    finally{state.busy=false;$("refresh").disabled=false;$("submit-reminder").disabled=false;}
  }
  async function mutate(action,payload) {
    if(state.busy)return false;state.busy=true;$("refresh").disabled=true;$("submit-reminder").disabled=true;setStatus("…");
    try{
      const result=await apiRequest("/api/reminders","POST",{action,...payload});
      if(action==="delete") state.reminders=state.reminders.filter(item=>item.id!==payload.id);
      else {
        const saved=cleanReminder(result.reminder);
        if(!saved)throw Object.assign(new Error(t.invalidResponse),{code:"INVALID_RESPONSE"});
        const index=state.reminders.findIndex(item=>item.id===saved.id);
        if(index<0)state.reminders.push(saved);else state.reminders[index]=saved;
      }
      renderList();setStatus(t.loaded,"ok");return true;
    } catch(error){setStatus(errorMessage(error),"error");return false;}
    finally{state.busy=false;$("refresh").disabled=false;$("submit-reminder").disabled=false;}
  }
  function renderList() {
    const list=$("reminders-list");list.replaceChildren();const sorted=[...state.reminders].sort((a,b)=>Number(a.done)-Number(b.done)||(a.dueDate||"9999").localeCompare(b.dueDate||"9999")||a.title.localeCompare(b.title));
    sorted.forEach(item=>{
      const li=document.createElement("li");li.className=`reminder${item.done?" done":""}`;
      const check=document.createElement("input");check.type="checkbox";check.checked=item.done;check.setAttribute("aria-label",item.done?t.incomplete:t.complete);check.addEventListener("change",()=>void mutate("update",{reminder:{...item,done:check.checked,updatedAt:new Date().toISOString()}}).then(ok=>{if(!ok)renderList();}));
      const content=document.createElement("div");content.className="reminder-content";const title=document.createElement("div");title.className="reminder-title";title.textContent=item.title;content.append(title);
      if(item.dueDate){const meta=document.createElement("div");meta.className="reminder-meta";meta.textContent=`${t.dueDate}: ${item.dueDate}`;content.append(meta);}
      if(item.notes){const notes=document.createElement("div");notes.className="reminder-notes";notes.textContent=item.notes;content.append(notes);}
      const actions=document.createElement("div");actions.className="reminder-actions";const edit=document.createElement("button");edit.type="button";edit.className="small-button";edit.textContent=t.edit;edit.addEventListener("click",()=>startEdit(item));
      const del=document.createElement("button");del.type="button";del.className="small-button delete";del.textContent=t.remove;del.addEventListener("click",()=>{if(confirm(t.confirmDelete))void mutate("delete",{id:item.id});});
      actions.append(edit,del);content.append(actions);li.append(check,content);list.append(li);
    });$("empty").hidden=sorted.length>0;$("count").textContent=String(sorted.length);
  }
  function startEdit(item){$("reminder-id").value=item.id;$("reminder-title").value=item.title;$("reminder-date").value=item.dueDate;$("reminder-notes").value=item.notes;$("submit-reminder").textContent=t.update;$("cancel-edit").hidden=false;$("reminder-title").focus();}
  function resetForm(){$("reminder-form").reset();$("reminder-id").value="";$("submit-reminder").textContent=t.add;$("cancel-edit").hidden=true;}
  function newId(){return crypto.randomUUID?crypto.randomUUID():`r-${Date.now()}-${Math.random().toString(36).slice(2,10)}`;}
  async function submitReminder(event){event.preventDefault();const title=$("reminder-title").value.trim();if(!title){setStatus(t.required,"error");return;}const id=$("reminder-id").value||newId(),current=state.reminders.find(x=>x.id===id);const reminder={id,title,dueDate:validDate($("reminder-date").value),notes:$("reminder-notes").value.trim().slice(0,1200),done:current?current.done:false,updatedAt:new Date().toISOString()};const ok=await mutate(current?"update":"create",{reminder});if(ok)resetForm();}
  function translate(){document.documentElement.lang=locale;document.title=t.title;const labels={eyebrow:t.eyebrow,title:t.title,"settings-toggle":t.settings,"settings-title":t.settingsTitle,"endpoint-label":t.endpoint,"key-label":t.key,"save-settings":t.saveSettings,"test-connection":t.testConnection,"cancel-settings":t.close,"settings-hint":t.settingsHint,refresh:t.refresh,"reminder-title-label":t.reminder,"reminder-date-label":t.due,"reminder-notes-label":t.notes,"submit-reminder":t.add,"cancel-edit":t.cancelEdit,"list-title":t.list,empty:t.empty,"footer-note":t.footer};for(const [id,value] of Object.entries(labels)){const el=$(id);if(!el)continue;if(id==="settings-toggle"){el.title=value;el.setAttribute("aria-label",value);}else el.textContent=value;}$("reminder-title").placeholder=t.reminderPlaceholder;$("reminder-notes").placeholder=t.notesPlaceholder;}
  $("settings-toggle").addEventListener("click",()=>{$("settings").hidden=!$("settings").hidden;if(!$("settings").hidden){$("endpoint").value=state.endpoint;$("access-key").value=state.key;}});
  $("save-settings").addEventListener("click",()=>void saveConfig());$("test-connection").addEventListener("click",()=>void testConnection());$("cancel-settings").addEventListener("click",()=>{$("settings").hidden=true;});$("refresh").addEventListener("click",()=>void loadReminders());$("reminder-form").addEventListener("submit",submitReminder);$("cancel-edit").addEventListener("click",resetForm);
  translate();void loadConfig().then(()=>{if(state.endpoint){$("settings").hidden=false;$("endpoint").value=state.endpoint;}});
})();
