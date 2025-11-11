// script.js
document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const keyInput = document.getElementById('key-input');
  const btnValidate = document.getElementById('btn-validate');
  const logEl = document.getElementById('log');
  const keyStatusEl = document.getElementById('key-status');
  const countdownEl = document.getElementById('countdown');
  const loginArea = document.getElementById('login-area');
  const menuArea = document.getElementById('menu-area');
  const functionsWrap = document.getElementById('functions');
  const activeKeysList = document.getElementById('active-keys-list');
  const toast = document.getElementById('toast');
  const fileInput = document.getElementById('file-input');
  const btnOpenFF = document.getElementById('btn-open-ff');
  const btnLogout = document.getElementById('btn-logout');
  const avatar = document.getElementById('avatar');
  const deviceInfoEl = document.getElementById('device-info');

  let countdownInterval = null;
  let blacklist = JSON.parse(localStorage.getItem('tm_blacklist') || '[]');

  // UTIL
  function log(msg){
    const t = new Date().toLocaleTimeString();
    logEl.textContent = `[${t}] ${msg}\n` + logEl.textContent;
    console.log(msg);
  }
  function toastShow(msg, ms=2200){
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(()=>toast.classList.remove('show'), ms);
  }

  // KEY parsing: TEAM-<num><unit>
  // support units (case-insensitive & Vietnamese):
  // phút / phut / p / m  -> minutes
  // giờ / gio / h         -> hours
  // ngày / ngay / d       -> days
  // tháng / thang / M    -> months (~30d)
  // năm / nam / y        -> years (~365d)
  function validateKeyFormat(key){
    if(!key || typeof key !== 'string') return false;
    if(!key.toUpperCase().startsWith('TEAM-')) return false;
    const rest = key.slice(5).trim();
    // accept: number OR number+unit
    const re = /^(\d+)\s*(phút|phut|p|m|giờ|gio|g|h|ngày|ngay|d|tháng|thang|M|năm|nam|y)?$/i;
    return re.test(rest);
  }

  function getMsFromKey(key){
    const rest = key.slice(5).trim();
    const re = /^(\d+)\s*(phút|phut|p|m|giờ|gio|g|h|ngày|ngay|d|tháng|thang|M|năm|nam|y)?$/i;
    const match = rest.match(re);
    if(!match) return 0;
    const num = parseInt(match[1],10);
    const unit = (match[2] || '').toLowerCase();

    if(unit === '' || ['phút','phut','p','m'].includes(unit)) return num * 60 * 1000;
    if(['giờ','gio','g','h'].includes(unit)) return num * 60 * 60 * 1000;
    if(['ngày','ngay','d'].includes(unit)) return num * 24 * 60 * 60 * 1000;
    if(['tháng','thang','m'].includes(unit) && unit !== 'm') return num * 30 * 24 * 60 * 60 * 1000;
    if(['năm','nam','y'].includes(unit)) return num * 365 * 24 * 60 * 60 * 1000;
    // fallback to minutes
    return num * 60 * 1000;
  }

  // storage helpers
  function saveKeyToStorage(key, expireMs){
    localStorage.setItem('tm_key', key);
    localStorage.setItem('tm_expire', expireMs.toString());
  }
  function clearKeyFromStorage(){
    localStorage.removeItem('tm_key');
    localStorage.removeItem('tm_expire');
  }
  function getStoredKey(){ return localStorage.getItem('tm_key'); }
  function getStoredExpire(){ return Number(localStorage.getItem('tm_expire') || 0); }

  // device info (Vietnamese)
  function fillDeviceInfo(){
    const ua = navigator.userAgent || 'Không xác định';
    let batteryText = 'Không hỗ trợ';
    if(navigator.getBattery){
      navigator.getBattery().then(b => {
        const level = Math.round(b.level*100)+'%';
        const charging = b.charging ? 'Đang sạc' : 'Không sạc';
        deviceInfoEl.textContent = `Pin: ${level} • ${charging} • Thiết bị: ${ua}`;
      }).catch(()=> deviceInfoEl.textContent = `Thiết bị: ${ua}`);
    } else {
      deviceInfoEl.textContent = `Thiết bị: ${ua}`;
    }
  }
  fillDeviceInfo();

  // UI helpers
  function setStatusOnline(){
    keyStatusEl.textContent = 'ONLINE';
    keyStatusEl.classList.remove('status-off');
    keyStatusEl.classList.add('status-on');
  }
  function setStatusOffline(){
    keyStatusEl.textContent = 'OFFLINE';
    keyStatusEl.classList.remove('status-on');
    keyStatusEl.classList.add('status-off');
  }

  // Countdown
  function startCountdown(){
    if(countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(()=>{
      const expire = getStoredExpire();
      const now = Date.now();
      const remain = expire - now;
      if(remain <= 0){
        clearInterval(countdownInterval);
        toastShow('Key đã hết hạn — đã bị khóa. Liên hệ admin để mua key mới', 5000);
        log('Key hết hạn — tự động logout và blacklist');
        const curKey = getStoredKey();
        if(curKey) {
          blacklistPush(curKey);
        }
        logoutToLogin();
        return;
      }
      countdownEl.textContent = formatMs(remain);
    },1000);
  }

  function formatMs(ms){
    if(ms <= 0) return '00:00:00';
    let s = Math.floor(ms/1000);
    const h = Math.floor(s/3600); s %= 3600;
    const m = Math.floor(s/60); s %= 60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }

  // blacklist
  function blacklistPush(key){
    if(!key) return;
    if(!blacklist.includes(key)){
      blacklist.push(key);
      localStorage.setItem('tm_blacklist', JSON.stringify(blacklist));
      updateActiveKeys();
    }
  }
  function isBlacklisted(key){
    return blacklist.includes(key);
  }

  // enable/disable function checkboxes
  function setFuncEnabled(enabled){
    const inputs = functionsWrap.querySelectorAll('input[type="checkbox"]');
    inputs.forEach(i => { i.disabled = !enabled; if(!enabled) i.checked = false; });
  }

  // Load saved function states
  function loadFuncStates(){
    const inputs = functionsWrap.querySelectorAll('input[type="checkbox"]');
    inputs.forEach(i=>{
      const k = 'tm_func_'+ i.dataset.func;
      i.checked = localStorage.getItem(k) === '1';
    });
  }
  function saveFuncState(name, checked){
    localStorage.setItem('tm_func_'+name, checked ? '1' : '0');
  }

  // update list of active keys (display blacklist too)
  function updateActiveKeys(){
    activeKeysList.innerHTML = '';
    const cur = getStoredKey();
    if(cur) {
      const li = document.createElement('li');
      li.textContent = `${cur} • ${getStoredExpire() ? new Date(getStoredExpire()).toLocaleString() : ''}`;
      activeKeysList.appendChild(li);
    }
    if(blacklist.length){
      const sep = document.createElement('li');
      sep.textContent = 'Key đã khóa:';
      sep.style.fontWeight='700'; sep.style.opacity='0.8';
      activeKeysList.appendChild(sep);
      blacklist.forEach(k=>{
        const li = document.createElement('li');
        li.textContent = k;
        li.style.opacity='0.7';
        activeKeysList.appendChild(li);
      });
    }
  }

  // login success: animate and show menu
  function showMenuAnimate(){
    loginArea.classList.add('hidden');
    menuArea.classList.remove('hidden');
    // subtle enter animation
    menuArea.style.opacity = 0;
    menuArea.style.transform = 'translateY(18px)';
    requestAnimationFrame(()=> {
      menuArea.style.transition = 'all 450ms ease';
      menuArea.style.opacity = 1;
      menuArea.style.transform = 'translateY(0)';
    });
  }

  // logout to login screen
  function logoutToLogin(){
    clearKeyFromStorage();
    setFuncEnabled(false);
    setStatusOffline();
    countdownEl.textContent = '00:00:00';
    menuArea.classList.add('hidden');
    loginArea.classList.remove('hidden');
    updateActiveKeys();
  }

  // validate button action
  btnValidate.addEventListener('click', ()=>{
    const raw = (keyInput.value || '').trim();
    if(!raw){
      toastShow('Vui lòng nhập key');
      log('Không nhập key');
      return;
    }
    if(!validateKeyFormat(raw)){
      toastShow('Key sai định dạng — VD: TEAM-30 (phút mặc định), TEAM-1d, TEAM-1tháng, TEAM-1năm');
      log('Key sai định dạng: '+ raw);
      return;
    }
    if(isBlacklisted(raw)){
      toastShow('Key này đã bị khóa. Liên hệ admin (Zalo)');
      log('Key đã bị khóa: '+ raw);
      return;
    }

    // simulate "loading kiểm tra key" animation
    btnValidate.disabled = true;
    btnValidate.textContent = 'Đang kiểm tra key...';
    keyInput.classList.add('blink-border');

    setTimeout(()=>{
      btnValidate.disabled = false;
      btnValidate.textContent = 'Xác nhận key 🔥';
      keyInput.classList.remove('blink-border');

      // If parse ok, accept
      const ms = getMsFromKey(raw);
      if(ms <= 0){
        toastShow('Thời gian trong key không hợp lệ');
        log('Time parse failed for key: ' + raw);
        return;
      }
      // Save
      const expireAt = Date.now() + ms;
      saveKeyToStorage(raw, expireAt);
      setStatusOnline();
      countdownEl.textContent = formatMs(ms);
      // open menu
      showMenuAnimate();
      setFuncEnabled(true);
      loadFuncStates();
      startCountdown();
      toastShow('Key hợp lệ — đã vào menu', 2000);
      log('Key hợp lệ: ' + raw);
      updateActiveKeys();
    }, 1200); // loading fake 1.2s
  });

  // function toggles
  functionsWrap.addEventListener('change', (e) => {
    const target = e.target;
    if(target && target.matches('input[type="checkbox"]')){
      const func = target.dataset.func;
      // only allow if key valid
      const curKey = getStoredKey();
      if(!curKey || isBlacklisted(curKey) || Date.now() >= getStoredExpire()){
        target.checked = false;
        toastShow('Key không hợp lệ — chức năng không thể bật');
        return;
      }
      saveFuncState(func, target.checked);
      toastShow(`${target.checked ? 'Bật' : 'Tắt'} chức năng ${func}`, 1600);
      log(`${target.checked ? 'Bật' : 'Tắt'} ${func}`);
    }
  });

  // open free fire
  btnOpenFF.addEventListener('click', ()=>{
    // try to open scheme; fallback show toast
    window.location.href = 'freefire://';
    setTimeout(()=>{
      toastShow('Nếu app không mở, thiết bị không hỗ trợ hoặc không cài Free Fire', 4000);
    },800);
  });

  // logout button
  btnLogout.addEventListener('click', ()=>{
    const cur = getStoredKey();
    if(cur) blacklistPush(cur);
    logoutToLogin();
    toastShow('Bạn đã đăng xuất — key bị khóa', 2500);
    log('Đã logout và blacklist key: ' + cur);
  });

  // file input
  fileInput.addEventListener('change', (ev)=>{
    const files = Array.from(ev.target.files || []);
    if(files.length){
      toastShow(`Đã chọn ${files.length} file`, 1800);
      log('User đã chọn ' + files.length + ' file');
    }
  });

  // init UI from storage
  function initFromStorage(){
    updateActiveKeys();
    const cur = getStoredKey();
    const expire = getStoredExpire();
    if(cur && expire && Date.now() < expire && !isBlacklisted(cur)){
      // directly open menu
      setStatusOnline();
      countdownEl.textContent = formatMs(expire - Date.now());
      showMenuAnimate();
      setFuncEnabled(true);
      loadFuncStates();
      startCountdown();
    } else {
      logoutToLogin();
    }
  }

  // initial
  initFromStorage();

  // fill avatar already set in html
  avatar.addEventListener('error', ()=>{ avatar.style.opacity=0.7; });

  // device info refresh
  // display approximate OS/UA + battery if available
  if(navigator.getBattery){
    navigator.getBattery().then(b => {
      const level = Math.round(b.level*100)+'%';
      const charging = b.charging ? 'Đang sạc' : 'Không sạc';
      deviceInfoEl.textContent = `Pin: ${level} • ${charging} • ${navigator.userAgent}`;
    }).catch(()=> deviceInfoEl.textContent = navigator.userAgent);
  } else {
    deviceInfoEl.textContent = navigator.userAgent;
  }

});