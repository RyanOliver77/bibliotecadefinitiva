/* ==========================================
   BIBLIOSYS - JAVASCRIPT PRINCIPAL
   Arquitetura em camadas:
   - Camada de Dados (Storage)
   - Camada de Negócio (Regras)
   - Camada de Controle (Handlers)
   - Camada de Apresentação (UI)
   ========================================== */

// ============================================================
// CAMADA DE DADOS - Persistência com LocalStorage
// ============================================================
class Storage {
    static get(key) {
        const data = localStorage.getItem(`bibliosys_${key}`);
        return data ? JSON.parse(data) : [];
    }

    static set(key, data) {
        localStorage.setItem(`bibliosys_${key}`, JSON.stringify(data));
    }

    static generateId(key) {
        const items = this.get(key);
        return items.length > 0 ? Math.max(...items.map(i => i.id)) + 1 : 1;
    }
}

// ============================================================
// CAMADA DE NEGÓCIO - Regras e Validações
// ============================================================
class BookService {
    static getAll() { return Storage.get('books'); }

    static getById(id) {
        return this.getAll().find(b => b.id === id);
    }

    static create(data) {
        const books = this.getAll();
        if (books.some(b => b.isbn === data.isbn)) {
            return { success: false, message: 'ISBN já cadastrado!' };
        }
        const newBook = {
            id: Storage.generateId('books'),
            ...data,
            copies: parseInt(data.copies),
            available: parseInt(data.copies),
            createdAt: new Date().toISOString()
        };
        books.push(newBook);
        Storage.set('books', books);
        this.logActivity(`Livro "${data.title}" adicionado`);
        return { success: true, message: 'Livro cadastrado com sucesso!' };
    }

    static update(id, data) {
        const books = this.getAll();
        const idx = books.findIndex(b => b.id === id);
        if (idx === -1) return { success: false, message: 'Livro não encontrado!' };

        const oldBook = books[idx];
        const diffCopies = parseInt(data.copies) - oldBook.copies;
        books[idx] = { ...oldBook, ...data, copies: parseInt(data.copies) };
        books[idx].available = Math.max(0, books[idx].available + diffCopies);

        Storage.set('books', books);
        this.logActivity(`Livro "${data.title}" atualizado`);
        return { success: true, message: 'Livro atualizado com sucesso!' };
    }

    static delete(id) {
        let books = this.getAll();
        const book = books.find(b => b.id === id);
        if (!book) return { success: false, message: 'Livro não encontrado!' };
        if (book.available < book.copies) {
            return { success: false, message: 'Não é possível excluir livro com empréstimos ativos!' };
        }
        books = books.filter(b => b.id !== id);
        Storage.set('books', books);
        this.logActivity(`Livro "${book.title}" removido`);
        return { success: true, message: 'Livro excluído com sucesso!' };
    }

    static search(query, category) {
        let books = this.getAll();
        if (query) {
            const q = query.toLowerCase();
            books = books.filter(b =>
                b.title.toLowerCase().includes(q) ||
                b.author.toLowerCase().includes(q) ||
                b.isbn.includes(q)
            );
        }
        if (category) {
            books = books.filter(b => b.category === category);
        }
        return books;
    }

    static logActivity(msg) {
        const logs = Storage.get('activity');
        logs.unshift({
            message: msg,
            time: new Date().toLocaleString('pt-BR')
        });
        if (logs.length > 50) logs.length = 50;
        Storage.set('activity', logs);
    }
}

class UserService {
    static getAll() { return Storage.get('users'); }

    static getById(id) { return this.getAll().find(u => u.id === id); }

    static validateCPF(cpf) {
        cpf = cpf.replace(/\D/g, '');
        return cpf.length === 11;
    }

    static create(data) {
        const users = this.getAll();
        const cleanCPF = data.cpf.replace(/\D/g, '');
        if (!this.validateCPF(cleanCPF)) {
            return { success: false, message: 'CPF inválido! Deve conter 11 dígitos.' };
        }
        if (users.some(u => u.cpf.replace(/\D/g, '') === cleanCPF)) {
            return { success: false, message: 'CPF já cadastrado!' };
        }
        if (!data.email.includes('@')) {
            return { success: false, message: 'Email inválido!' };
        }
        const newUser = {
            id: Storage.generateId('users'),
            ...data,
            cpf: cleanCPF.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4'),
            createdAt: new Date().toISOString()
        };
        users.push(newUser);
        Storage.set('users', users);
        BookService.logActivity(`Usuário "${data.name}" cadastrado`);
        return { success: true, message: 'Usuário cadastrado com sucesso!' };
    }

    static update(id, data) {
        const users = this.getAll();
        const idx = users.findIndex(u => u.id === id);
        if (idx === -1) return { success: false, message: 'Usuário não encontrado!' };
        users[idx] = { ...users[idx], ...data };
        Storage.set('users', users);
        BookService.logActivity(`Usuário "${data.name}" atualizado`);
        return { success: true, message: 'Usuário atualizado com sucesso!' };
    }

    static delete(id) {
        let users = this.getAll();
        const user = users.find(u => u.id === id);
        if (!user) return { success: false, message: 'Usuário não encontrado!' };
        const loans = LoanService.getAll();
        if (loans.some(l => l.userId === id && l.status === 'Ativo')) {
            return { success: false, message: 'Usuário possui empréstimos ativos!' };
        }
        users = users.filter(u => u.id !== id);
        Storage.set('users', users);
        BookService.logActivity(`Usuário "${user.name}" removido`);
        return { success: true, message: 'Usuário excluído com sucesso!' };
    }

    static search(query, type) {
        let users = this.getAll();
        if (query) {
            const q = query.toLowerCase();
            users = users.filter(u =>
                u.name.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                u.cpf.includes(q)
            );
        }
        if (type) {
            users = users.filter(u => u.type === type);
        }
        return users;
    }
}

class LoanService {
    static getAll() { return Storage.get('loans'); }

    static getById(id) { return this.getAll().find(l => l.id === id); }

    static create(data) {
        const loans = this.getAll();
        const book = BookService.getById(parseInt(data.bookId));
        if (!book) return { success: false, message: 'Livro não encontrado!' };
        if (book.available <= 0) return { success: false, message: 'Livro sem cópias disponíveis!' };

        const user = UserService.getById(parseInt(data.userId));
        if (!user) return { success: false, message: 'Usuário não encontrado!' };

        // Verificar se usuário tem multa pendente
        const fines = Storage.get('fines');
        if (fines.some(f => f.userId === parseInt(data.userId) && f.status === 'Pendente')) {
            return { success: false, message: 'Usuário possui multa pendente!' };
        }

        const today = new Date();
        const returnDate = new Date(today);
        returnDate.setDate(returnDate.getDate() + 14); // 14 dias para devolver

        const newLoan = {
            id: Storage.generateId('loans'),
            userId: parseInt(data.userId),
            bookId: parseInt(data.bookId),
            loanDate: today.toISOString().split('T')[0],
            expectedReturnDate: returnDate.toISOString().split('T')[0],
            returnDate: null,
            status: 'Ativo'
        };
        loans.push(newLoan);
        Storage.set('loans', loans);

        // Atualizar disponibilidade
        const books = BookService.getAll();
        const bIdx = books.findIndex(b => b.id === book.id);
        books[bIdx].available--;
        Storage.set('books', books);

        BookService.logActivity(`Empréstimo: "${user.name}" → "${book.title}"`);
        return { success: true, message: 'Empréstimo registrado com sucesso!' };
    }

    static returnBook(id) {
        const loans = this.getAll();
        const idx = loans.findIndex(l => l.id === id);
        if (idx === -1) return { success: false, message: 'Empréstimo não encontrado!' };
        if (loans[idx].status === 'Devolvido') {
            return { success: false, message: 'Livro já devolvido!' };
        }

        const today = new Date();
        loans[idx].returnDate = today.toISOString().split('T')[0];
        loans[idx].status = today > new Date(loans[idx].expectedReturnDate) ? 'Atrasado' : 'Devolvido';
        Storage.set('loans', loans);

        // Devolver cópia
        const books = BookService.getAll();
        const bIdx = books.findIndex(b => b.id === loans[idx].bookId);
        if (bIdx !== -1) {
            books[bIdx].available++;
            Storage.set('books', books);
        }

        // Gerar multa se atrasado
        if (loans[idx].status === 'Atrasado') {
            FineService.createFromLoan(loans[idx]);
        }

        // Verificar reserva
        const reservations = Storage.get('reservations');
        const pendingRes = reservations.find(r => r.bookId === loans[idx].bookId && r.status === 'Pendente');
        if (pendingRes) {
            BookService.logActivity(`Reserva de "${pendingRes.userId}" para livro #${loans[idx].bookId} - notificar`);
        }

        const user = UserService.getById(loans[idx].userId);
        const book = BookService.getById(loans[idx].bookId);
        BookService.logActivity(`Devolução: "${book.title}" por "${user.name}"`);
        return { success: true, message: 'Devolução registrada com sucesso!' };
    }

    static checkLateLoans() {
        const loans = this.getAll();
        const today = new Date();
        let updated = false;
        loans.forEach(loan => {
            if (loan.status === 'Ativo' && today > new Date(loan.expectedReturnDate)) {
                loan.status = 'Atrasado';
                updated = true;
            }
        });
        if (updated) Storage.set('loans', loans);
    }
}

class ReservationService {
    static getAll() { return Storage.get('reservations'); }

    static create(data) {
        const reservations = this.getAll();
        const book = BookService.getById(parseInt(data.bookId));
        if (!book) return { success: false, message: 'Livro não encontrado!' };

        const user = UserService.getById(parseInt(data.userId));
        if (!user) return { success: false, message: 'Usuário não encontrado!' };

        if (reservations.some(r => r.userId === parseInt(data.userId) && r.bookId === parseInt(data.bookId) && r.status === 'Pendente')) {
            return { success: false, message: 'Usuário já possui reserva para este livro!' };
        }

        const newRes = {
            id: Storage.generateId('reservations'),
            userId: parseInt(data.userId),
            bookId: parseInt(data.bookId),
            reservationDate: new Date().toISOString().split('T')[0],
            status: 'Pendente'
        };
        reservations.push(newRes);
        Storage.set('reservations', reservations);
        BookService.logActivity(`Reserva: "${user.name}" → "${book.title}"`);
        return { success: true, message: 'Reserva registrada com sucesso!' };
    }

    static cancel(id) {
        const reservations = this.getAll();
        const idx = reservations.findIndex(r => r.id === id);
        if (idx === -1) return { success: false, message: 'Reserva não encontrada!' };
        reservations[idx].status = 'Cancelada';
        Storage.set('reservations', reservations);
        BookService.logActivity(`Reserva #${id} cancelada`);
        return { success: true, message: 'Reserva cancelada com sucesso!' };
    }
}

class FineService {
    static getAll() { return Storage.get('fines'); }

    static createFromLoan(loan) {
        const fines = this.getAll();
        const today = new Date();
        const expected = new Date(loan.expectedReturnDate);
        const daysLate = Math.ceil((today - expected) / (1000 * 60 * 60 * 24));
        const amount = daysLate * 2.00; // R$ 2,00 por dia

        if (fines.some(f => f.loanId === loan.id)) return;

        const newFine = {
            id: Storage.generateId('fines'),
            loanId: loan.id,
            userId: loan.userId,
            bookId: loan.bookId,
            daysLate: daysLate,
            amount: amount,
            status: 'Pendente',
            createdAt: today.toISOString().split('T')[0]
        };
        fines.push(newFine);
        Storage.set('fines', fines);
    }

    static generateFines() {
        const loans = LoanService.getAll();
        const today = new Date();
        let count = 0;
        loans.forEach(loan => {
            if (loan.status === 'Atrasado') {
                this.createFromLoan(loan);
                count++;
            }
        });
        return count;
    }

    static pay(id) {
        const fines = this.getAll();
        const idx = fines.findIndex(f => f.id === id);
        if (idx === -1) return { success: false, message: 'Multa não encontrada!' };
        fines[idx].status = 'Pago';
        fines[idx].paidAt = new Date().toISOString().split('T')[0];
        Storage.set('fines', fines);
        const user = UserService.getById(fines[idx].userId);
        BookService.logActivity(`Multa de ${user.name} paga`);
        return { success: true, message: 'Multa registrada como paga!' };
    }
}

// ============================================================
// CAMADA DE APRESENTAÇÃO - Interface do Usuário
// ============================================================
const App = {
    init() {
        this.setupNavigation();
        this.setupSearchListeners();
        this.loadSection('dashboard');
    },

    // --- Navegação ---
    setupNavigation() {
        document.querySelectorAll('.nav-btn[data-section]').forEach(btn => {
            btn.addEventListener('click', () => {
                const section = btn.dataset.section;
                this.loadSection(section);
                document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                // Fechar sidebar no mobile
                document.getElementById('sidebar').classList.remove('open');
            });
        });

        document.getElementById('menuToggle').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('open');
        });

        // Fechar sidebar ao clicar fora no mobile
        document.addEventListener('click', (e) => {
            const sidebar = document.getElementById('sidebar');
            const toggle = document.getElementById('menuToggle');
            if (window.innerWidth <= 768 && !sidebar.contains(e.target) && !toggle.contains(e.target)) {
                sidebar.classList.remove('open');
            }
        });
    },

    loadSection(section) {
        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        const target = document.getElementById(`section-${section}`);
        if (target) {
            target.classList.add('active');
        }

        const titles = {
            dashboard: '📊 Dashboard',
            books: '📖 Gestão de Livros',
            users: '👥 Gestão de Usuários',
            loans: '🔄 Gestão de Empréstimos',
            reservations: '📋 Gestão de Reservas',
            fines: '💰 Gestão de Multas'
        };
        document.getElementById('pageTitle').textContent = titles[section] || 'Dashboard';

        // Carregar dados da seção
        switch(section) {
            case 'dashboard': BookApp.renderDashboard(); break;
            case 'books': BookApp.renderTable(); break;
            case 'users': UserApp.renderTable(); break;
            case 'loans': LoanApp.renderTable(); break;
            case 'reservations': ReservationApp.renderTable(); break;
            case 'fines': FineApp.renderTable(); break;
        }
    },

    setupSearchListeners() {
        document.getElementById('searchBooks')?.addEventListener('input', () => BookApp.renderTable());
        document.getElementById('filterCategory')?.addEventListener('change', () => BookApp.renderTable());
        document.getElementById('searchUsers')?.addEventListener('input', () => UserApp.renderTable());
        document.getElementById('filterType')?.addEventListener('change', () => UserApp.renderTable());
        document.getElementById('searchLoans')?.addEventListener('input', () => LoanApp.renderTable());
        document.getElementById('filterLoanStatus')?.addEventListener('change', () => LoanApp.renderTable());
    },

    // --- Modal ---
    openModal(title, bodyHTML, footerHTML) {
        document.getElementById('modalTitle').textContent = title;
        document.getElementById('modalBody').innerHTML = bodyHTML;
        document.getElementById('modalFooter').innerHTML = footerHTML;
        document.getElementById('modalOverlay').classList.add('active');
    },

    closeModal() {
        document.getElementById('modalOverlay').classList.remove('active');
    },

    // --- Toast ---
    showToast(message, type = 'success') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
        toast.innerHTML = `<span>${icons[type] || '✅'}</span> ${message}`;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }
};

// ============================================================
// CAMADA DE CONTROLE - Handlers de cada módulo
// ============================================================
const BookApp = {
    renderTable() {
        const query = document.getElementById('searchBooks').value;
        const category = document.getElementById('filterCategory').value;
        const books = BookService.search(query, category);
        const tbody = document.querySelector('#booksTable tbody');

        if (books.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><div class="icon">📚</div><p>Nenhum livro encontrado</p></div></td></tr>`;
            return;
        }

        tbody.innerHTML = books.map(book => `
            <tr>
                <td>#${book.id}</td>
                <td><strong>${this.escape(book.title)}</strong></td>
                <td>${this.escape(book.author)}</td>
                <td><code>${book.isbn}</code></td>
                <td>${book.year}</td>
                <td>${book.category}</td>
                <td>${book.copies}</td>
                <td><span class="status ${book.available > 0 ? 'status-disponivel' : 'status-indisponivel'}">${book.available}</span></td>
                <td>
                    <div class="actions-cell">
                        <button class="btn btn-sm btn-outline" onclick="BookApp.edit(${book.id})">✏️ Editar</button>
                        <button class="btn btn-sm btn-danger" onclick="BookApp.delete(${book.id})">🗑️ Excluir</button>
                    </div>
                </td>
            </tr>
        `).join('');
    },

    openModal(bookId = null) {
        const book = bookId ? BookService.getById(bookId) : null;
        const isEdit = !!book;

        const bodyHTML = `
            <form id="bookForm" class="form-grid">
                <div class="form-group full-width">
                    <label>Título *</label>
                    <input type="text" name="title" value="${book ? this.escape(book.title) : ''}" required>
                </div>
                <div class="form-group">
                    <label>Autor *</label>
                    <input type="text" name="author" value="${book ? this.escape(book.author) : ''}" required>
                </div>
                <div class="form-group">
                    <label>ISBN *</label>
                    <input type="text" name="isbn" value="${book ? book.isbn : ''}" required placeholder="978-0-00-000000-0">
                </div>
                <div class="form-group">
                    <label>Ano de Publicação *</label>
                    <input type="number" name="year" value="${book ? book.year : ''}" required min="1000" max="2030">
                </div>
                <div class="form-group">
                    <label>Categoria *</label>
                    <select name="category" required>
                        <option value="">Selecione...</option>
                        ${['Ficção','Não-Ficção','Ciência','Tecnologia','História','Filosofia','Literatura','Educação'].map(c =>
                            `<option value="${c}" ${book && book.category === c ? 'selected' : ''}>${c}</option>`
                        ).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label>Nº de Cópias *</label>
                    <input type="number" name="copies" value="${book ? book.copies : '1'}" required min="1">
                </div>
            </form>
        `;

        const footerHTML = `
            <button class="btn btn-outline" onclick="App.closeModal()">Cancelar</button>
            <button class="btn btn-primary" onclick="BookApp.save(${bookId || 'null'})">${isEdit ? '💾 Salvar' : '➕ Cadastrar'}</button>
        `;

        App.openModal(isEdit ? 'Editar Livro' : 'Novo Livro', bodyHTML, footerHTML);
    },

    save(bookId) {
        const form = document.getElementById('bookForm');
        const data = Object.fromEntries(new FormData(form));

        // Validações
        if (!data.title || !data.author || !data.isbn || !data.year || !data.category || !data.copies) {
            App.showToast('Preencha todos os campos!', 'error');
            return;
        }

        const result = bookId
            ? BookService.update(bookId, data)
            : BookService.create(data);

        if (result.success) {
            App.showToast(result.message, 'success');
            App.closeModal();
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    edit(id) {
        this.openModal(id);
    },

    delete(id) {
        if (!confirm('Tem certeza que deseja excluir este livro?')) return;
        const result = BookService.delete(id);
        if (result.success) {
            App.showToast(result.message, 'success');
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    renderDashboard() {
        const books = BookService.getAll();
        const users = UserService.getAll();
        const loans = LoanService.getAll();
        const reservations = ReservationService.getAll();
        const fines = FineService.getAll();

        LoanService.checkLateLoans();

        const activeLoans = loans.filter(l => l.status === 'Ativo').length;
        const lateLoans = loans.filter(l => l.status === 'Atrasado').length;
        const pendingFines = fines.filter(f => f.status === 'Pendente');
        const totalFines = pendingFines.reduce((sum, f) => sum + f.amount, 0);

        document.getElementById('statBooks').textContent = books.length;
        document.getElementById('statUsers').textContent = users.length;
        document.getElementById('statLoans').textContent = activeLoans;
        document.getElementById('statReservations').textContent = reservations.filter(r => r.status === 'Pendente').length;
        document.getElementById('statFines').textContent = `R$ ${totalFines.toFixed(2).replace('.', ',')}`;
        document.getElementById('statLate').textContent = lateLoans;
        document.getElementById('badgeTotal').textContent = `Total: ${books.length + users.length + loans.length}`;

        // Gráfico de categorias
        const categories = {};
        books.forEach(b => { categories[b.category] = (categories[b.category] || 0) + 1; });
        const maxCount = Math.max(...Object.values(categories), 1);
        const colors = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

        document.getElementById('categoryChart').innerHTML = Object.entries(categories)
            .sort((a, b) => b[1] - a[1])
            .map(([cat, count], i) => `
                <div class="bar-item">
                    <span class="bar-label">${cat}</span>
                    <div class="bar-track">
                        <div class="bar-fill" style="width:${(count/maxCount)*100}%;background:${colors[i % colors.length]}">${count}</div>
                    </div>
                </div>
            `).join('') || '<p style="color:var(--gray-400)">Nenhum dado disponível</p>';

        // Log de atividades
        const logs = Storage.get('activity');
        document.getElementById('activityLog').innerHTML = logs.slice(0, 10).map(log => `
            <li><span class="activity-time">${log.time}</span> ${log.message}</li>
        `).join('') || '<li style="color:var(--gray-400)">Nenhuma atividade registrada</li>';
    },

    escape(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};

const UserApp = {
    renderTable() {
        const query = document.getElementById('searchUsers').value;
        const type = document.getElementById('filterType').value;
        const users = UserService.search(query, type);
        const tbody = document.querySelector('#usersTable tbody');

        if (users.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="icon">👥</div><p>Nenhum usuário encontrado</p></div></td></tr>`;
            return;
        }

        tbody.innerHTML = users.map(user => `
            <tr>
                <td>#${user.id}</td>
                <td><strong>${this.escape(user.name)}</strong></td>
                <td>${this.escape(user.email)}</td>
                <td>${user.phone}</td>
                <td>${user.cpf}</td>
                <td><span class="status status-ativo">${user.type}</span></td>
                <td>${new Date(user.createdAt).toLocaleDateString('pt-BR')}</td>
                <td>
                    <div class="actions-cell">
                        <button class="btn btn-sm btn-outline" onclick="UserApp.edit(${user.id})">✏️ Editar</button>
                        <button class="btn btn-sm btn-danger" onclick="UserApp.delete(${user.id})">🗑️ Excluir</button>
                    </div>
                </td>
            </tr>
        `).join('');
    },

    openModal(userId = null) {
        const user = userId ? UserService.getById(userId) : null;
        const isEdit = !!user;

        const bodyHTML = `
            <form id="userForm" class="form-grid">
                <div class="form-group full-width">
                    <label>Nome Completo *</label>
                    <input type="text" name="name" value="${user ? this.escape(user.name) : ''}" required>
                </div>
                <div class="form-group">
                    <label>Email *</label>
                    <input type="email" name="email" value="${user ? this.escape(user.email) : ''}" required>
                </div>
                <div class="form-group">
                    <label>Telefone *</label>
                    <input type="text" name="phone" value="${user ? user.phone : ''}" required placeholder="(00) 00000-0000">
                </div>
                <div class="form-group">
                    <label>CPF *</label>
                    <input type="text" name="cpf" value="${user ? user.cpf : ''}" required placeholder="000.000.000-00" maxlength="14">
                </div>
                <div class="form-group">
                    <label>Tipo de Usuário *</label>
                    <select name="type" required>
                        <option value="">Selecione...</option>
                        ${['Estudante','Professor','Funcionário','Externo'].map(t =>
                            `<option value="${t}" ${user && user.type === t ? 'selected' : ''}>${t}</option>`
                        ).join('')}
                    </select>
                </div>
            </form>
        `;

        const footerHTML = `
            <button class="btn btn-outline" onclick="App.closeModal()">Cancelar</button>
            <button class="btn btn-primary" onclick="UserApp.save(${userId || 'null'})">${isEdit ? '💾 Salvar' : '➕ Cadastrar'}</button>
        `;

        App.openModal(isEdit ? 'Editar Usuário' : 'Novo Usuário', bodyHTML, footerHTML);
    },

    save(userId) {
        const form = document.getElementById('userForm');
        const data = Object.fromEntries(new FormData(form));

        if (!data.name || !data.email || !data.phone || !data.cpf || !data.type) {
            App.showToast('Preencha todos os campos!', 'error');
            return;
        }

        const result = userId
            ? UserService.update(userId, data)
            : UserService.create(data);

        if (result.success) {
            App.showToast(result.message, 'success');
            App.closeModal();
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    edit(id) { this.openModal(id); },

    delete(id) {
        if (!confirm('Tem certeza que deseja excluir este usuário?')) return;
        const result = UserService.delete(id);
        if (result.success) {
            App.showToast(result.message, 'success');
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    escape(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};

const LoanApp = {
    renderTable() {
        LoanService.checkLateLoans();

        const query = document.getElementById('searchLoans').value.toLowerCase();
        const statusFilter = document.getElementById('filterLoanStatus').value;
        let loans = LoanService.getAll();

        if (statusFilter) {
            loans = loans.filter(l => l.status === statusFilter);
        }

        const tbody = document.querySelector('#loansTable tbody');

        if (loans.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="icon">🔄</div><p>Nenhum empréstimo encontrado</p></div></td></tr>`;
            return;
        }

        tbody.innerHTML = loans.sort((a, b) => b.id - a.id).map(loan => {
            const user = UserService.getById(loan.userId);
            const book = BookService.getById(loan.bookId);
            const statusClass = loan.status === 'Ativo' ? 'status-ativo' :
                               loan.status === 'Devolvido' ? 'status-devolvido' : 'status-atrasado';

            return `
                <tr>
                    <td>#${loan.id}</td>
                    <td>${user ? this.escape(user.name) : 'N/A'}</td>
                    <td>${book ? this.escape(book.title) : 'N/A'}</td>
                    <td>${new Date(loan.loanDate).toLocaleDateString('pt-BR')}</td>
                    <td>${new Date(loan.expectedReturnDate).toLocaleDateString('pt-BR')}</td>
                    <td>${loan.returnDate ? new Date(loan.returnDate).toLocaleDateString('pt-BR') : '-'}</td>
                    <td><span class="status ${statusClass}">${loan.status}</span></td>
                    <td>
                        ${loan.status === 'Ativo' || loan.status === 'Atrasado' ?
                            `<button class="btn btn-sm btn-success" onclick="LoanApp.returnBook(${loan.id})">📥 Devolver</button>` :
                            '<span style="color:var(--gray-400)">Concluído</span>'
                        }
                    </td>
                </tr>
            `;
        }).join('');
    },

    openModal() {
        const users = UserService.getAll();
        const books = BookService.getAll().filter(b => b.available > 0);

        const bodyHTML = `
            <form id="loanForm" class="form-grid">
                <div class="form-group full-width">
                    <label>Usuário *</label>
                    <select name="userId" required>
                        <option value="">Selecione o usuário...</option>
                        ${users.map(u => `<option value="${u.id}">${this.escape(u.name)} (${u.type})</option>`).join('')}
                    </select>
                </div>
                <div class="form-group full-width">
                    <label>Livro *</label>
                    <select name="bookId" required>
                        <option value="">Selecione o livro...</option>
                        ${books.map(b => `<option value="${b.id}">${this.escape(b.title)} - ${this.escape(b.author)} (${b.available} disp.)</option>`).join('')}
                    </select>
                </div>
            </form>
            <p style="margin-top:12px;font-size:0.8rem;color:var(--gray-500);">
                ℹ️ Prazo de devolução: 14 dias a partir da data de empréstimo.<br>
                ℹ️ Usuários com multas pendentes não podem realizar empréstimos.
            </p>
        `;

        const footerHTML = `
            <button class="btn btn-outline" onclick="App.closeModal()">Cancelar</button>
            <button class="btn btn-primary" onclick="LoanApp.save()">➕ Registrar Empréstimo</button>
        `;

        App.openModal('Novo Empréstimo', bodyHTML, footerHTML);
    },

    save() {
        const form = document.getElementById('loanForm');
        const data = Object.fromEntries(new FormData(form));

        if (!data.userId || !data.bookId) {
            App.showToast('Selecione usuário e livro!', 'error');
            return;
        }

        const result = LoanService.create(data);
        if (result.success) {
            App.showToast(result.message, 'success');
            App.closeModal();
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    returnBook(id) {
        if (!confirm('Confirmar devolução deste livro?')) return;
        const result = LoanService.returnBook(id);
        if (result.success) {
            App.showToast(result.message, 'success');
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    escape(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};

const ReservationApp = {
    renderTable() {
        const reservations = ReservationService.getAll();
        const tbody = document.querySelector('#reservationsTable tbody');

        if (reservations.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="icon">📋</div><p>Nenhuma reserva encontrada</p></div></td></tr>`;
            return;
        }

        tbody.innerHTML = reservations.sort((a, b) => b.id - a.id).map(res => {
            const user = UserService.getById(res.userId);
            const book = BookService.getById(res.bookId);
            const statusClass = res.status === 'Pendente' ? 'status-reservado' :
                               res.status === 'Ativa' ? 'status-ativo' : 'status-devolvido';

            return `
                <tr>
                    <td>#${res.id}</td>
                    <td>${user ? this.escape(user.name) : 'N/A'}</td>
                    <td>${book ? this.escape(book.title) : 'N/A'}</td>
                    <td>${new Date(res.reservationDate).toLocaleDateString('pt-BR')}</td>
                    <td><span class="status ${statusClass}">${res.status}</span></td>
                    <td>
                        ${res.status === 'Pendente' ?
                            `<button class="btn btn-sm btn-danger" onclick="ReservationApp.cancel(${res.id})">❌ Cancelar</button>` :
                            '<span style="color:var(--gray-400)">Concluída</span>'
                        }
                    </td>
                </tr>
            `;
        }).join('');
    },

    openModal() {
        const users = UserService.getAll();
        const books = BookService.getAll();

        const bodyHTML = `
            <form id="reservationForm" class="form-grid">
                <div class="form-group full-width">
                    <label>Usuário *</label>
                    <select name="userId" required>
                        <option value="">Selecione o usuário...</option>
                        ${users.map(u => `<option value="${u.id}">${this.escape(u.name)}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group full-width">
                    <label>Livro *</label>
                    <select name="bookId" required>
                        <option value="">Selecione o livro...</option>
                        ${books.map(b => `<option value="${b.id}">${this.escape(b.title)} - ${this.escape(b.author)}</option>`).join('')}
                    </select>
                </div>
            </form>
        `;

        const footerHTML = `
            <button class="btn btn-outline" onclick="App.closeModal()">Cancelar</button>
            <button class="btn btn-primary" onclick="ReservationApp.save()">➕ Registrar Reserva</button>
        `;

        App.openModal('Nova Reserva', bodyHTML, footerHTML);
    },

    save() {
        const form = document.getElementById('reservationForm');
        const data = Object.fromEntries(new FormData(form));

        if (!data.userId || !data.bookId) {
            App.showToast('Selecione usuário e livro!', 'error');
            return;
        }

        const result = ReservationService.create(data);
        if (result.success) {
            App.showToast(result.message, 'success');
            App.closeModal();
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    cancel(id) {
        if (!confirm('Cancelar esta reserva?')) return;
        const result = ReservationService.cancel(id);
        if (result.success) {
            App.showToast(result.message, 'success');
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    escape(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};

const FineApp = {
    renderTable() {
        const fines = FineService.getAll();
        const tbody = document.querySelector('#finesTable tbody');

        if (fines.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="icon">💰</div><p>Nenhuma multa registrada</p></div></td></tr>`;
            return;
        }

        tbody.innerHTML = fines.sort((a, b) => b.id - a.id).map(fine => {
            const user = UserService.getById(fine.userId);
            const book = BookService.getById(fine.bookId);
            const statusClass = fine.status === 'Pendente' ? 'status-pendente' : 'status-pago';

            return `
                <tr>
                    <td>#${fine.id}</td>
                    <td>${user ? this.escape(user.name) : 'N/A'}</td>
                    <td>${book ? this.escape(book.title) : 'N/A'}</td>
                    <td>${fine.daysLate} dias</td>
                    <td><strong>R$ ${fine.amount.toFixed(2).replace('.', ',')}</strong></td>
                    <td><span class="status ${statusClass}">${fine.status}</span></td>
                    <td>
                        ${fine.status === 'Pendente' ?
                            `<button class="btn btn-sm btn-success" onclick="FineApp.pay(${fine.id})">💵 Pagar</button>` :
                            '<span style="color:var(--gray-400)">Pago</span>'
                        }
                    </td>
                </tr>
            `;
        }).join('');
    },

    generateFines() {
        const count = FineService.generateFines();
        if (count > 0) {
            App.showToast(`${count} multa(s) gerada(s) automaticamente!`, 'warning');
            this.renderTable();
        } else {
            App.showToast('Nenhuma multa pendente para gerar.', 'info');
        }
    },

    pay(id) {
        if (!confirm('Confirmar pagamento desta multa?')) return;
        const result = FineService.pay(id);
        if (result.success) {
            App.showToast(result.message, 'success');
            this.renderTable();
        } else {
            App.showToast(result.message, 'error');
        }
    },

    escape(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};

// ============================================================
// INICIALIZAÇÃO
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    App.init();

    // Dados de exemplo se vazio
    if (BookService.getAll().length === 0) {
        const sampleBooks = [
            { title: 'Dom Casmurro', author: 'Machado de Assis', isbn: '978-85-359-0277-6', year: 1899, category: 'Literatura', copies: 3 },
            { title: 'Clean Code', author: 'Robert C. Martin', isbn: '978-0-13-235088-4', year: 2008, category: 'Tecnologia', copies: 2 },
            { title: 'O Mundo de Sofia', author: 'Jostein Gaarder', isbn: '978-85-716-4432-5', year: 1991, category: 'Filosofia', copies: 4 },
            { title: 'Sapiens', author: 'Yuval Harari', isbn: '978-85-254-3268-3', year: 2011, category: 'História', copies: 2 },
            { title: 'A Breve História do Tempo', author: 'Stephen Hawking', isbn: '978-85-754-4011-1', year: 1988, category: 'Ciência', copies: 3 },
            { title: '1984', author: 'George Orwell', isbn: '978-0-45-152493-5', year: 1949, category: 'Ficção', copies: 5 }
        ];
        sampleBooks.forEach(b => BookService.create(b));

        const sampleUsers = [
            { name: 'Ana Silva', email: 'ana@email.com', phone: '(11) 99999-1111', cpf: '12345678901', type: 'Estudante' },
            { name: 'Carlos Santos', email: 'carlos@email.com', phone: '(11) 99999-2222', cpf: '23456789012', type: 'Professor' },
            { name: 'Maria Oliveira', email: 'maria@email.com', phone: '(11) 99999-3333', cpf: '34567890123', type: 'Estudante' }
        ];
        sampleUsers.forEach(u => UserService.create(u));

        // Empréstimo de exemplo
        LoanService.create({ userId: 1, bookId: 1 });
    }
});