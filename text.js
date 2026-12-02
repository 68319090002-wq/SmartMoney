import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, 
  signOut, onAuthStateChanged, updateProfile, sendPasswordResetEmail,
  sendEmailVerification, deleteUser
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { 
  getFirestore, doc, setDoc, getDoc, deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCIdK5gblMx4BF8iQ7jzrHfA7-exKXlPtU",
  authDomain: "yxng-j.firebaseapp.com",
  projectId: "yxng-j",
  storageBucket: "yxng-j.firebasestorage.app",
  messagingSenderId: "647698141537",
  appId: "1:647698141537:web:09dea871dc3cb4c4293520",
  measurementId: "G-QVJV3VKX25"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const app = {
  state: {
    user: null,
    userEmail: null,
    budget: 0,
    formulaType: '50/30/20',
    customFormula: { needs: 50, wants: 30, savings: 20 },
    expenses: [],
    history: [],
    selectedHistoryIndex: 0
  },
  charts: { pie: null, bar: null },
  stickyObserver: null,

  init() {
    onAuthStateChanged(auth, async (user) => {
      if (user && user.emailVerified) {
        this.state.user = user.displayName || user.email;
        this.state.userEmail = user.email; 
        await this.loadData();
        this.navigate('dashboard');
      } else {
        this.state.user = null;
        this.state.userEmail = null;
        this.state.budget = 0;
        this.state.expenses = [];
        this.state.history = [];
        this.navigate('home');
      }
    });
  },

  async loadData() {
    if (!auth.currentUser) return;
    try {
      const docRef = doc(db, "user_data", auth.currentUser.uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const parsed = docSnap.data();
        this.state.budget = parsed.budget || 0;
        this.state.formulaType = parsed.formulaType || '50/30/20';
        this.state.customFormula = parsed.customFormula || { needs: 50, wants: 30, savings: 20 };
        this.state.expenses = parsed.expenses || [];
        // เก็บประวัติไม่เกิน 5 ครั้งเสมอ
        this.state.history = (parsed.history || []).slice(0, 5);
      }
    } catch (error) {
      console.error("Error loading data from Firestore:", error);
    }
  },

  async saveData() {
    if (!auth.currentUser) return;
    try {
      await setDoc(doc(db, "user_data", auth.currentUser.uid), {
        budget: this.state.budget,
        formulaType: this.state.formulaType,
        customFormula: this.state.customFormula,
        expenses: this.state.expenses,
        history: this.state.history.slice(0, 5)
      }, { merge: true });
    } catch (error) {
      console.error("Error saving data to Firestore:", error);
    }
  },

  toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar && overlay) {
      sidebar.classList.toggle('-translate-x-full');
      overlay.classList.toggle('hidden');
    }
  },

  navigate(view) {
    if (this.stickyObserver) {
      this.stickyObserver.disconnect();
      this.stickyObserver = null;
    }

    if ((view === 'dashboard' || view === 'summary' || view === 'profile') && !this.state.user) {
      view = 'login';
    }

    const sidebar = document.getElementById('sidebar');
    if (sidebar && !sidebar.classList.contains('-translate-x-full')) {
      this.toggleSidebar();
    }

    const navGuest = document.getElementById('nav-guest');
    const sidebarToggle = document.getElementById('sidebar-toggle');
    if (navGuest) navGuest.classList.toggle('hidden', !!this.state.user);
    if (sidebarToggle) sidebarToggle.classList.toggle('hidden', !this.state.user);
    
    if (this.state.user) {
      const greeting = document.getElementById('user-greeting');
      if (greeting) greeting.innerText = `สวัสดี, ${this.state.user}`;
    }

    const contentBox = document.getElementById('app-content');
    const template = document.getElementById(`tpl-${view}`);
    
    if (template && contentBox) {
      contentBox.innerHTML = template.innerHTML;
    }

    if (view === 'login') {
      const savedEmail = localStorage.getItem('saved_email');
      if (savedEmail) {
        const emailInput = document.getElementById('login-email');
        const rememberCheck = document.getElementById('remember-email');
        if (emailInput && rememberCheck) {
          emailInput.value = savedEmail;
          rememberCheck.checked = true;
        }
      }
    }
    
    if (window.lucide) {
      lucide.createIcons();
    }

    if (view === 'dashboard') this.initDashboard();
    if (view === 'summary') this.initSummary();
    if (view === 'profile') this.initProfile();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  formatCurrencyInput(input) {
    let value = input.value.replace(/,/g, '');
    if (isNaN(value) || value === '' || parseFloat(value) < 0) {
      input.value = '';
      return;
    }
    const parts = value.split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-US');
    input.value = parts.join('.');
  },

  parseCurrency(val) {
    if (!val) return 0;
    return Math.max(0, parseFloat(String(val).replace(/,/g, '')) || 0);
  },

  async register(e) {
    e.preventDefault();
    const username = document.getElementById('reg-username').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;

    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      await updateProfile(user, { displayName: username });
      await sendEmailVerification(user);

      // บันทึกเวลาที่สมัคร (createdAt) เพื่อใช้ตรวจสอบอายุ 30 นาที
      await setDoc(doc(db, "user_data", user.uid), {
        createdAt: Date.now(),
        budget: 0,
        formulaType: '50/30/20',
        customFormula: { needs: 50, wants: 30, savings: 20 },
        expenses: [],
        history: []
      });

      localStorage.setItem('saved_email', email);
      await signOut(auth);
      alert("สมัครสมาชิกสำเร็จ! กรุณายืนยันอีเมลภายใน 30 นาที มิฉะนั้นบัญชีจะถูกลบออกจากระบบ");
      this.navigate('login');
    } catch (error) {
      console.error("Error:", error);
      if (error.code === 'auth/email-already-in-use') {
        alert('อีเมลนี้ถูกใช้งานแล้ว!');
      } else {
        alert("เกิดข้อผิดพลาด: " + error.message);
      }
    }
  },
  
  async login(e) {
    e.preventDefault();
    const emailInput = document.getElementById('login-email');
    const rememberEmail = document.getElementById('remember-email');
    
    if (rememberEmail && rememberEmail.checked) {
      localStorage.setItem('saved_email', emailInput.value.trim());
    } else {
      localStorage.removeItem('saved_email');
    }

    try {
      const userCredential = await signInWithEmailAndPassword(auth, emailInput.value.trim(), document.getElementById('login-password').value);
      const user = userCredential.user;

      if (!user.emailVerified) {
        // ตรวจสอบเวลาที่สมัคร (30 นาที = 30 * 60 * 1000 มิลลิวินาที)
        const docRef = doc(db, "user_data", user.uid);
        const docSnap = await getDoc(docRef);
        const createdAt = docSnap.exists() && docSnap.data().createdAt 
          ? docSnap.data().createdAt 
          : new Date(user.metadata.creationTime).getTime();

        const elapsedMs = Date.now() - createdAt;
        const limitMs = 30 * 60 * 1000;

        if (elapsedMs > limitMs) {
          // เกิน 30 นาที ลบข้อมูลใน Firestore และลบบัญชีออกจาก Firebase Auth
          try {
            await deleteDoc(docRef);
            await deleteUser(user);
            alert('บัญชีนี้ไม่ได้ยืนยันอีเมลภายใน 30 นาที ระบบได้ลบข้อมูลและอีเมลนี้ออกจากฐานข้อมูลแล้ว กรุณาสมัครสมาชิกใหม่อีกครั้ง');
          } catch (delError) {
            console.error("Error deleting expired user:", delError);
            await signOut(auth);
            alert('บัญชีหมดเวลายืนยันแล้ว กรุณาติดต่อผู้ดูแลระบบหรือสมัครใหม่');
          }
        } else {
          const remainMin = Math.ceil((limitMs - elapsedMs) / 60000);
          await signOut(auth);
          alert(`กรุณายืนยันอีเมลของคุณก่อนเข้าสู่ระบบ! (เหลือเวลาอีกประมาณ ${remainMin} นาที ก่อนบัญชีจะถูกลบ)`);
        }
        return;
      }
    } catch (error) {
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        alert('อีเมลหรือรหัสผ่านไม่ถูกต้อง!');
      } else {
        alert('เกิดข้อผิดพลาด: ' + error.message);
      }
    }
  },

  async logout() {
    if (confirm('คุณต้องการออกจากระบบใช่หรือไม่?')) {
      await signOut(auth);
    }
  },

  initDashboard() {
    const budgetInput = document.getElementById('input-budget');
    if (!budgetInput) return;

    if (this.state.budget > 0) budgetInput.value = this.state.budget.toLocaleString('en-US');
    
    budgetInput.addEventListener('input', (e) => {
      this.state.budget = this.parseCurrency(e.target.value);
      this.updateDashboardUI();
      this.saveData();
    });

    ['needs', 'wants', 'savings'].forEach(key => {
      const input = document.getElementById(`c-${key}`);
      if (!input) return;
      input.value = this.state.customFormula[key];
      input.addEventListener('input', (e) => {
        this.state.customFormula[key] = Math.max(0, parseFloat(e.target.value) || 0);
        this.updateDashboardUI();
        this.saveData();
      });
    });
    this.setFormula(this.state.formulaType);

    const mainCard = document.getElementById('main-dashboard-card');
    const stickyBar = document.getElementById('sticky-summary-bar');
    if (mainCard && stickyBar) {
      this.stickyObserver = new IntersectionObserver((entries) => {
        const isCardHidden = !entries[0].isIntersecting;
        stickyBar.classList.toggle('-translate-y-full', !isCardHidden);
        stickyBar.classList.toggle('opacity-0', !isCardHidden);
        stickyBar.classList.toggle('pointer-events-none', !isCardHidden);
      }, { threshold: 0, rootMargin: '-64px 0px 0px 0px' });
      this.stickyObserver.observe(mainCard);
    }
  },

  initProfile() {
    const user = auth.currentUser;
    if (user) {
      document.getElementById('profile-username').value = user.displayName || '';
      document.getElementById('profile-email').value = user.email || '';
    }
  },

  async updateProfile(e) {
    e.preventDefault();
    const newName = document.getElementById('profile-username').value.trim();
    if (auth.currentUser && newName) {
      try {
        await updateProfile(auth.currentUser, { displayName: newName });
        this.state.user = newName;
        const greeting = document.getElementById('user-greeting');
        if (greeting) greeting.innerText = `สวัสดี, ${this.state.user}`;
        alert('อัปเดตชื่อเรียบร้อยแล้ว');
        this.navigate('profile');
      } catch (error) {
        alert('ไม่สามารถอัปเดตชื่อได้: ' + error.message);
      }
    }
  },

  async sendPasswordReset() {
    if (this.state.userEmail) {
      try {
        await sendPasswordResetEmail(auth, this.state.userEmail);
        alert('ส่งลิงก์เปลี่ยนรหัสผ่านไปที่อีเมลแล้ว');
      } catch (error) {
        alert('เกิดข้อผิดพลาดในการส่งอีเมล: ' + error.message);
      }
    }
  },

  setFormula(type) {
    this.state.formulaType = type;
    document.querySelectorAll('.f-btn').forEach(btn => btn.className = "f-btn py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:border-blue-300 hover:text-blue-600 transition-all");
    let activeId = type === '50/30/20' ? 'btn-f-503020' : (type === '80/20' ? 'btn-f-8020' : 'btn-f-custom');
    const activeBtn = document.getElementById(activeId);
    if (activeBtn) activeBtn.className = "f-btn py-2.5 rounded-xl border border-blue-500 text-sm font-bold text-blue-700 bg-blue-50 shadow-sm transition-all";
    
    const customBox = document.getElementById('custom-formula-box');
    if (customBox) customBox.classList.toggle('hidden', type !== 'custom');
    this.updateDashboardUI();
    this.saveData();
  },

  addExpense(e) {
    e.preventDefault();
    if (this.state.budget <= 0) return alert('กรุณากรอกยอดเงินรวมก่อนบันทึกค่าใช้จ่าย');
    const name = document.getElementById('exp-name').value.trim();
    const amount = this.parseCurrency(document.getElementById('exp-amount').value);
    const category = document.getElementById('exp-category').value;
    if (name && amount > 0) {
      this.state.expenses.unshift({ id: Date.now(), name, amount, category });
      document.getElementById('exp-name').value = '';
      document.getElementById('exp-amount').value = '';
      this.updateDashboardUI();
      this.saveData();
    }
  },

  deleteExpense(id) {
    this.state.expenses = this.state.expenses.filter(exp => exp.id !== id);
    this.updateDashboardUI();
    this.saveData();
  },

  getFormulaConfig() {
    if (this.state.formulaType === '50/30/20') return { needs: 50, wants: 30, savings: 20 };
    if (this.state.formulaType === '80/20') return { needs: 80, wants: 0, savings: 20 };
    return this.state.customFormula;
  },

  updateDashboardUI() {
    const f = this.getFormulaConfig();
    const sumPercent = f.needs + f.wants + f.savings;
    const sumText = document.getElementById('custom-sum-text');
    if (sumText) {
      sumText.innerText = `รวม: ${sumPercent}%`;
      sumText.className = sumPercent === 100 ? "text-sm font-bold text-emerald-600" : "text-sm font-bold text-rose-500";
    }

    const totalExp = this.state.expenses.reduce((sum, exp) => sum + exp.amount, 0);
    const remain = this.state.budget - totalExp;

    document.getElementById('dash-budget').innerText = this.state.budget.toLocaleString('en-US');
    document.getElementById('dash-expense').innerText = totalExp.toLocaleString('en-US') + ' ฿';
    document.getElementById('dash-remain').innerText = remain.toLocaleString('en-US') + ' ฿';
    document.getElementById('dash-remain').className = remain >= 0 ? "font-bold text-emerald-400 text-xl" : "font-bold text-rose-400 text-xl";

    const stickyBudget = document.getElementById('sticky-budget');
    const stickyExpense = document.getElementById('sticky-expense');
    const stickyRemain = document.getElementById('sticky-remain');
    if (stickyBudget && stickyExpense && stickyRemain) {
      stickyBudget.innerText = this.state.budget.toLocaleString('en-US') + ' ฿';
      stickyExpense.innerText = totalExp.toLocaleString('en-US') + ' ฿';
      stickyRemain.innerText = remain.toLocaleString('en-US') + ' ฿';
      stickyRemain.className = remain >= 0 ? "font-bold text-emerald-400" : "font-bold text-rose-400";
    }

    const hasBudget = this.state.budget > 0;
    const lockHint = document.getElementById('budget-lock-hint');
    if (lockHint) lockHint.classList.toggle('hidden', hasBudget);

    document.querySelectorAll('.requires-budget').forEach(el => {
      el.classList.toggle('opacity-40', !hasBudget);
      el.classList.toggle('pointer-events-none', !hasBudget);
      el.classList.toggle('select-none', !hasBudget);
    });

    let breakdownHtml = '';
    const renderBar = (label, pct, colorHex) => {
      if (pct <= 0) return '';
      const val = (this.state.budget * pct) / 100;
      const barWidth = Math.min(pct, 100);
      return `
        <div>
          <div class="flex justify-between text-xs mb-1.5 font-medium">
            <span class="text-slate-300">${label} (${pct}%)</span>
            <span>${val.toLocaleString('en-US')} ฿</span>
          </div>
          <div class="w-full bg-slate-700/50 rounded-full h-1.5 overflow-hidden">
            <div class="h-full rounded-full" style="width: ${barWidth}%; background-color: ${colorHex}"></div>
          </div>
        </div>`;
    };
    breakdownHtml += renderBar('จำเป็น', f.needs, '#3b82f6');
    breakdownHtml += renderBar('ต้องการ', f.wants, '#a855f7');
    breakdownHtml += renderBar('เงินออม', f.savings, '#10b981');
    document.getElementById('dash-breakdown').innerHTML = breakdownHtml;

    document.getElementById('exp-count').innerText = this.state.expenses.length;
    const listHtml = this.state.expenses.length === 0 
      ? '<div class="text-center text-slate-400 py-10 text-sm">ยังไม่มีรายการค่าใช้จ่าย</div>' 
      : this.state.expenses.map(exp => `
        <div class="exp-item flex justify-between items-center p-3 sm:p-4 hover:bg-slate-50 rounded-2xl border border-transparent hover:border-slate-100 transition-colors group">
          <div class="flex items-center">
            <div class="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-lg mr-3 shadow-sm border border-slate-200/60">${getCategoryEmoji(exp.category)}</div>
            <div class="flex flex-col">
              <span class="font-semibold text-slate-800 text-sm">${escapeHTML(exp.name)}</span>
              <span class="text-xs text-slate-500">${escapeHTML(exp.category)}</span>
            </div>
          </div>
          <div class="flex items-center space-x-3">
            <span class="font-bold text-slate-700 text-sm">-${exp.amount.toLocaleString('en-US')} ฿</span>
            <button onclick="app.deleteExpense(${exp.id})" class="delete-btn text-slate-400 hover:text-rose-500 bg-white shadow-sm p-1.5 rounded-lg border border-slate-200 hover:border-rose-200 hover:bg-rose-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>`).join('');
    document.getElementById('exp-list').innerHTML = listHtml;
    if (window.lucide) {
      lucide.createIcons();
    }
  },

  saveSessionToHistory() {
    if (this.state.budget <= 0) return alert('กรุณาระบุยอดเงินงบประมาณให้ถูกต้องก่อนบันทึก');
    
    const totalExp = this.state.expenses.reduce((sum, exp) => sum + exp.amount, 0);
    this.state.history.unshift({
      id: Date.now(),
      date: new Date().toLocaleString('th-TH'),
      budget: this.state.budget,
      expenses: totalExp,
      remain: this.state.budget - totalExp,
      allExpensesDetail: [...this.state.expenses]
    });

    // หากเกิน 5 ครั้ง ให้ลบอันที่เก่าที่สุดออกอัตโนมัติ
    if (this.state.history.length > 5) {
      this.state.history = this.state.history.slice(0, 5);
    }

    this.state.selectedHistoryIndex = 0; // ชี้ไปที่ครั้งล่าสุดเสมอ
    this.state.budget = 0;
    this.state.expenses = [];
    this.saveData();
    
    this.navigate('summary');
  },

  selectHistory(index) {
    this.state.selectedHistoryIndex = index;
    this.renderHistorySelector();
    this.renderSessionPieAndTable(index);
  },

  renderHistorySelector() {
    const container = document.getElementById('history-selector');
    if (!container) return;

    if (this.state.history.length === 0) {
      container.innerHTML = '<span class="text-sm text-slate-400">ยังไม่มีประวัติการบันทึก</span>';
      return;
    }

    container.innerHTML = this.state.history.map((h, idx) => {
      const isSelected = idx === this.state.selectedHistoryIndex;
      const label = idx === 0 ? 'ครั้งล่าสุด' : `ย้อนหลังครั้งที่ ${idx + 1}`;
      const shortDate = h.date.split(' ')[0];
      const activeClass = isSelected 
        ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600';

      return `
        <button onclick="app.selectHistory(${idx})" class="px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-all ${activeClass}">
          ${label} <span class="opacity-75 text-[11px] ml-1">(${shortDate})</span>
        </button>
      `;
    }).join('');
  },

  renderSessionPieAndTable(index) {
    const session = this.state.history[index];
    const badge = document.getElementById('pie-session-badge');
    const dateSpan = document.getElementById('table-session-date');
    const tbody = document.getElementById('summary-items-table');

    if (!session) {
      if (badge) badge.innerText = 'ไม่มีข้อมูล';
      if (dateSpan) dateSpan.innerText = '';
      if (tbody) tbody.innerHTML = '<tr><td colspan="2" class="px-6 py-12 text-center text-slate-400">ยังไม่มีข้อมูลค่าใช้จ่ายให้สรุป</td></tr>';
      
      if (this.charts.pie) this.charts.pie.destroy();
      const pieCtx = document.getElementById('chart-pie').getContext('2d');
      this.charts.pie = new Chart(pieCtx, {
        type: 'pie',
        data: { labels: ['ไม่มีข้อมูล'], datasets: [{ data: [1], backgroundColor: ['#f1f5f9'], borderWidth: 0 }] },
        options: { maintainAspectRatio: false, plugins: { tooltip: { enabled: false } } }
      });
      return;
    }

    if (badge) badge.innerText = index === 0 ? 'ครั้งล่าสุด' : `ย้อนหลังครั้งที่ ${index + 1}`;
    if (dateSpan) dateSpan.innerText = `บันทึกเมื่อ: ${session.date}`;

    const sessionExpenses = session.allExpensesDetail || [];
    const userEntriesTotals = sessionExpenses.reduce((acc, curr) => {
      acc[curr.name] = (acc[curr.name] || 0) + curr.amount;
      return acc;
    }, {});

    if (Object.keys(userEntriesTotals).length === 0) {
      tbody.innerHTML = '<tr><td colspan="2" class="px-6 py-12 text-center text-slate-400">ไม่มีรายการค่าใช้จ่ายในรอบนี้</td></tr>';
    } else {
      const sortedEntries = Object.entries(userEntriesTotals).sort((a, b) => b[1] - a[1]);
      tbody.innerHTML = sortedEntries.map(([name, amount]) => `
        <tr class="hover:bg-slate-50/80 transition-colors">
          <td class="px-6 py-4 font-semibold text-slate-700">${escapeHTML(name)}</td>
          <td class="px-6 py-4 font-bold text-rose-500 text-right">-${amount.toLocaleString('en-US')} ฿</td>
        </tr>
      `).join('');
    }

    const pieData = { ...userEntriesTotals };
    if (session.remain > 0) {
      pieData['ยอดเงินคงเหลือ'] = session.remain;
    }

    if (this.charts.pie) this.charts.pie.destroy();
    const pieCtx = document.getElementById('chart-pie').getContext('2d');
    const pieLabels = Object.keys(pieData);
    const pieValues = Object.values(pieData);

    const chartColors = pieLabels.map((label, idx) => {
      if (label === 'ยอดเงินคงเหลือ') return '#10b981';
      const palette = ['#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6', '#f97316'];
      return palette[idx % palette.length];
    });

    if (pieLabels.length === 0) {
      this.charts.pie = new Chart(pieCtx, {
        type: 'pie',
        data: { labels: ['ไม่มีข้อมูล'], datasets: [{ data: [1], backgroundColor: ['#f1f5f9'], borderWidth: 0 }] },
        options: { maintainAspectRatio: false, plugins: { tooltip: { enabled: false } } }
      });
    } else {
      this.charts.pie = new Chart(pieCtx, {
        type: 'pie',
        data: {
          labels: pieLabels,
          datasets: [{
            data: pieValues,
            backgroundColor: chartColors,
            borderWidth: 2,
            borderColor: '#ffffff',
            hoverOffset: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'right',
              labels: { usePointStyle: true, boxWidth: 8, font: { family: "'Prompt', sans-serif" } }
            },
            tooltip: {
              enabled: true,
              backgroundColor: 'rgba(15, 23, 42, 0.9)',
              titleFont: { family: "'Prompt', sans-serif", size: 14 },
              bodyFont: { family: "'Prompt', sans-serif", size: 14, weight: 'bold' },
              padding: 12,
              cornerRadius: 8,
              callbacks: {
                label: function(context) {
                  let label = context.label || '';
                  if (label) { label += ': '; }
                  if (context.parsed !== null) {
                    label += context.parsed.toLocaleString('en-US') + ' ฿';
                  }
                  return label;
                }
              }
            }
          }
        }
      });
    }
  },

  initSummary() {
    if (this.state.selectedHistoryIndex >= this.state.history.length) {
      this.state.selectedHistoryIndex = 0;
    }

    // แสดงปุ่มเลือกดูประวัติ และ กราฟวงกลม + ตารางของรอบที่เลือก
    this.renderHistorySelector();
    this.renderSessionPieAndTable(this.state.selectedHistoryIndex);

    // กราฟแท่งแสดงแนวโน้ม 5 ครั้งล่าสุด
    if (this.charts.bar) this.charts.bar.destroy();
    const barCtx = document.getElementById('chart-bar').getContext('2d');
    const recent = [...this.state.history].slice(0, 5).reverse();
    
    Chart.defaults.font.family = "'Prompt', sans-serif";
    this.charts.bar = new Chart(barCtx, {
      type: 'bar',
      data: {
        labels: recent.length > 0 ? recent.map(h => h.date.split(' ')[0]) : ['ยังไม่มีข้อมูล'],
        datasets: [
          { label: 'งบที่ตั้งไว้', data: recent.map(h => h.budget), backgroundColor: '#cbd5e1', borderRadius: 6, barPercentage: 0.6 },
          { label: 'ใช้ไปจริง', data: recent.map(h => h.expenses), backgroundColor: '#3b82f6', borderRadius: 6, barPercentage: 0.6 }
        ]
      },
      options: { 
        responsive: true, 
        maintainAspectRatio: false,
        scales: { x: { grid: { display: false } }, y: { border: { dash: [4, 4] }, grid: { color: '#f1f5f9' } } },
        plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } } }
      }
    });
  },

  clearHistory() {
    if (this.state.history.length === 0 && this.state.expenses.length === 0) return alert('ไม่มีประวัติให้ลบ');
    if (confirm('คุณแน่ใจหรือไม่ว่าจะลบประวัติและข้อมูลทั้งหมดทิ้ง?')) {
      this.state.history = [];
      this.state.expenses = [];
      this.state.budget = 0;
      this.state.selectedHistoryIndex = 0;
      this.saveData();
      this.initSummary();
    }
  }
};

function getCategoryEmoji(category) {
  if (category.includes('อาหาร')) return '🍔';
  if (category.includes('เดินทาง')) return '🚗';
  if (category.includes('ที่พัก')) return '🏠';
  if (category.includes('ช้อปปิ้ง')) return '🛍️';
  if (category.includes('บันเทิง')) return '🎬';
  return '📦';
}

window.app = app;
window.onload = () => app.init();