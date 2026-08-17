// ============================================================
//  MEEZAN BANK ATM SYSTEM — Full OOP Implementation (JS)
// ============================================================

// ===== CUSTOM EXCEPTIONS =====
class InvalidPINError extends Error { constructor(m) { super(m || "Invalid PIN."); this.name = "InvalidPINError"; } }
class CardBlockedError extends Error { constructor(m) { super(m || "Card is blocked."); this.name = "CardBlockedError"; } }
class InsufficientBalanceError extends Error { constructor(m) { super(m || "Insufficient balance."); this.name = "InsufficientBalanceError"; } }
class InsufficientATMFundsError extends Error { constructor(m) { super(m || "ATM has insufficient cash."); this.name = "InsufficientATMFundsError"; } }
class InvalidAmountError extends Error { constructor(m) { super(m || "Invalid amount."); this.name = "InvalidAmountError"; } }
class AccountInactiveError extends Error { constructor(m) { super(m || "Account is inactive."); this.name = "AccountInactiveError"; } }
class DailyLimitExceededError extends Error { constructor(m) { super(m || "Daily limit exceeded."); this.name = "DailyLimitExceededError"; } }
class InvalidAccountError extends Error { constructor(m) { super(m || "Invalid account."); this.name = "InvalidAccountError"; } }

// ===== TRANSACTION BASE CLASS =====
class Transaction {
    constructor(amount, account, type) {
        this.txnId = "TXN-" + (10000 + Math.floor(Math.random() * 89999));
        this.amount = amount;
        this.account = account;
        this.type = type;
        this.date = new Date();
        this.status = "SUCCESS";
    }
    getFormatted() {
        const d = this.date;
        const day = String(d.getDate()).padStart(2, '0');
        const mon = d.toLocaleString('default', { month: 'short' });
        const sign = this.type === "DEPOSIT" || this.type === "CREDIT" ? "+" : "-";
        return { date: `${day}-${mon}`, type: this.type, amount: `${sign}Rs. ${this.amount.toLocaleString()}`, id: this.txnId };
    }
}

class DepositTransaction extends Transaction {
    constructor(amount, account) { super(amount, account, "DEPOSIT"); }
}

class WithdrawalTransaction extends Transaction {
    constructor(amount, account) { super(amount, account, "WITHDRAWAL"); }
    getFee() { return 50; }
}

class TransferTransaction extends Transaction {
    constructor(amount, account, direction) {
        super(amount, account, direction === "out" ? "TRANSFER OUT" : "TRANSFER IN");
    }
    getFee() { return 100; }
}

// ===== ABSTRACT ACCOUNT CLASS =====
class Account {
    #balance;
    #pin;
    constructor(accountNumber, holderName, initialBalance, pin) {
        if (new.target === Account) throw new Error("Account is abstract.");
        this.accountNumber = accountNumber;
        this.holderName = holderName;
        this.#balance = initialBalance;
        this.#pin = String(pin);
        this.status = "ACTIVE";
        this.transactions = [];
        this.dailyWithdrawn = 0;
        this.dailyDate = new Date().toDateString();
        this.DAILY_LIMIT = 100000;
    }

    get balance() { return this.#balance; }
    get maskedAccount() { return "**** " + this.accountNumber.slice(-4); }

    _resetDailyIfNeeded() {
        const today = new Date().toDateString();
        if (this.dailyDate !== today) { this.dailyWithdrawn = 0; this.dailyDate = today; }
    }

    verifyPIN(pin) { return String(pin) === this.#pin; }

    changePIN(newPin) {
        if (!/^\d{4}$/.test(String(newPin))) throw new InvalidPINError("PIN must be exactly 4 digits.");
        this.#pin = String(newPin);
        return true;
    }

    deposit(amount) {
        if (this.status !== "ACTIVE") throw new AccountInactiveError();
        if (!amount || amount <= 0) throw new InvalidAmountError("Deposit amount must be positive.");
        this.#balance += amount;
        const txn = new DepositTransaction(amount, this.accountNumber);
        this.transactions.push(txn);
        return txn;
    }

    // Overridden in subclasses
    calculateWithdrawalLimit() { throw new Error("Must implement calculateWithdrawalLimit()"); }

    withdraw(amount) {
        if (this.status !== "ACTIVE") throw new AccountInactiveError();
        if (!amount || amount <= 0) throw new InvalidAmountError("Amount must be positive.");
        if (amount < 500) throw new InvalidAmountError("Minimum withdrawal is Rs. 500.");
        this.calculateWithdrawalLimit(amount); // polymorphism
        this._resetDailyIfNeeded();
        if (this.dailyWithdrawn + amount > this.DAILY_LIMIT)
            throw new DailyLimitExceededError(`Daily limit exceeded. Maximum daily withdrawal is Rs. ${this.DAILY_LIMIT.toLocaleString()} (1 Lac). Please reduce your amount or process a smaller transaction.`);
        if (this.#balance - amount < this._minBalance())
            throw new InsufficientBalanceError(`Insufficient balance. Min balance: Rs. ${this._minBalance().toLocaleString()}`);
        this.#balance -= amount;
        this.dailyWithdrawn += amount;
        const txn = new WithdrawalTransaction(amount, this.accountNumber);
        this.transactions.push(txn);
        return txn;
    }

    transfer(amount, targetAccount) {
        if (this.status !== "ACTIVE") throw new AccountInactiveError("Sender account inactive.");
        if (targetAccount.status !== "ACTIVE") throw new AccountInactiveError("Receiver account inactive.");
        if (!targetAccount) throw new InvalidAccountError("Receiver account not found.");
        if (this.accountNumber === targetAccount.accountNumber) throw new InvalidAccountError("Cannot transfer to same account.");
        if (!amount || amount <= 0) throw new InvalidAmountError("Transfer amount must be positive.");
        if (this.#balance - amount < this._minBalance()) throw new InsufficientBalanceError();
        this.#balance -= amount;
        targetAccount._credit(amount, this.accountNumber);
        const debitTxn = new TransferTransaction(amount, this.accountNumber, "out");
        this.transactions.push(debitTxn);
        return debitTxn;
    }

    _credit(amount) {
        this.#balance += amount;
        const creditTxn = new TransferTransaction(amount, this.accountNumber, "in");
        this.transactions.push(creditTxn);
    }

    _minBalance() { return 0; }

    getMiniStatement() { return this.transactions.slice(-5).reverse(); }
}

// ===== SAVINGS ACCOUNT =====
class SavingsAccount extends Account {
    constructor(accountNumber, holderName, initialBalance, pin) {
        super(accountNumber, holderName, initialBalance, pin);
        this.type = "SAVINGS";
        this.MIN_BALANCE = 5000;
        this.MAX_TXN_WITHDRAWAL = 50000;
    }

    _minBalance() { return this.MIN_BALANCE; }

    calculateWithdrawalLimit(amount) {
        if (amount > this.MAX_TXN_WITHDRAWAL)
            throw new InvalidAmountError(`Max withdrawal per transaction for Savings: Rs. ${this.MAX_TXN_WITHDRAWAL.toLocaleString()}`);
    }
}

// ===== CURRENT ACCOUNT =====
class CurrentAccount extends Account {
    constructor(accountNumber, holderName, initialBalance, pin) {
        super(accountNumber, holderName, initialBalance, pin);
        this.type = "CURRENT";
        this.OVERDRAFT_LIMIT = 50000;
        this.MAX_TXN_WITHDRAWAL = 100000;
    }

    _minBalance() { return -this.OVERDRAFT_LIMIT; }

    calculateWithdrawalLimit(amount) {
        if (amount > this.MAX_TXN_WITHDRAWAL)
            throw new InvalidAmountError(`Max withdrawal per transaction for Current: Rs. ${this.MAX_TXN_WITHDRAWAL.toLocaleString()}`);
    }
}

// ===== CARD CLASS =====
class Card {
    constructor(cardNumber, account) {
        this.cardNumber = cardNumber;
        this.account = account;
        this.status = "ACTIVE"; // ACTIVE | BLOCKED
        this.failedAttempts = 0;
        this.MAX_ATTEMPTS = 3;
    }

    recordFailedAttempt() {
        this.failedAttempts++;
        if (this.failedAttempts >= this.MAX_ATTEMPTS) {
            this.status = "BLOCKED";
            throw new CardBlockedError("Card blocked after 3 failed attempts.");
        }
        return this.MAX_ATTEMPTS - this.failedAttempts;
    }

    resetAttempts() { this.failedAttempts = 0; }
}

// ===== CUSTOMER CLASS =====
class Customer {
    constructor(customerId, name, phone, email) {
        this.customerId = customerId;
        this.name = name;
        this.phone = phone;
        this.email = email;
        this.accounts = [];
        this.cards = [];
    }

    addAccount(account) { this.accounts.push(account); }
    addCard(card) { this.cards.push(card); }
    getCard(cardNumber) { return this.cards.find(c => c.cardNumber === cardNumber) || null; }
}

// ===== ATM CLASS =====
class ATM {
    constructor() {
        this.cash = { 500: 20, 1000: 30, 5000: 10 }; // note denomination → count
        this.totalCash = this._calcTotal();
        this.customers = {};
        this.accounts = {};
        this.currentCard = null;
        this.currentAccount = null;
        this._lastTxn = null;
    }

    _calcTotal() {
        return Object.entries(this.cash).reduce((s, [denom, cnt]) => s + Number(denom) * cnt, 0);
    }

    registerCustomer(customer) { this.customers[customer.customerId] = customer; }
    registerAccount(account) { this.accounts[account.accountNumber] = account; }
    getAccount(accNum) { return this.accounts[accNum] || null; }

    dispense(amount) {
        const denoms = [5000, 1000, 500];
        let remaining = amount;
        const used = {};
        for (const d of denoms) {
            if (remaining <= 0) break;
            const need = Math.floor(remaining / d);
            const avail = this.cash[d] || 0;
            const take = Math.min(need, avail);
            if (take > 0) { used[d] = take; remaining -= d * take; }
        }
        if (remaining !== 0) throw new InsufficientATMFundsError("Amount not dispensable with available notes.");
        if (this.totalCash < amount) throw new InsufficientATMFundsError("ATM has insufficient cash.");
        for (const [d, cnt] of Object.entries(used)) { this.cash[d] -= cnt; }
        this.totalCash = this._calcTotal();
        return used;
    }

    insertCard(cardNumber, customer) {
        const card = customer.getCard(cardNumber);
        if (!card) throw new InvalidAccountError("Card not found.");
        if (card.status === "BLOCKED") throw new CardBlockedError();
        this.currentCard = card;
        this.currentAccount = card.account;
        return card;
    }

    verifyPIN(pin) {
        if (!this.currentCard) throw new Error("No card inserted.");
        if (this.currentCard.status === "BLOCKED") throw new CardBlockedError();
        if (this.currentAccount.verifyPIN(pin)) {
            this.currentCard.resetAttempts();
            return true;
        }
        const remaining = this.currentCard.recordFailedAttempt();
        throw new InvalidPINError(`Incorrect PIN. ${remaining} attempt(s) remaining.`);
    }

    ejectCard() {
        this.currentCard = null;
        this.currentAccount = null;
        this._lastTxn = null;
    }
}

// ============================================================
//  DEMO DATA SETUP
// ============================================================
const atmMachine = new ATM();

// Savings customer
const cust1 = new Customer("C001", "Ali Hassan", "0300-1234567", "ali@email.com");
const acc1 = new SavingsAccount("10001234", "Ali Hassan", 75000, "6331");
const card1 = new Card("4111111111111234", acc1);
cust1.addAccount(acc1);
cust1.addCard(card1);

// Add some demo transactions to acc1
acc1.deposit(50000);
acc1.deposit(20000);
try { acc1.withdraw(10000); } catch (e) { }
try { acc1.withdraw(5000); } catch (e) { }

// Current account customer
const cust2 = new Customer("C002", "Sara Khan", "0321-9876543", "sara@email.com");
const acc2 = new CurrentAccount("10005678", "Sara Khan", 120000, "5678");
const card2 = new Card("4111111111115678", acc2);
cust2.addAccount(acc2);
cust2.addCard(card2);

atmMachine.registerCustomer(cust1);
atmMachine.registerCustomer(cust2);
atmMachine.registerAccount(acc1);
atmMachine.registerAccount(acc2);

// ============================================================
//  UI STATE
// ============================================================
let pinBuffer = "";
let currentCustomer = cust1; // demo: always cust1 (card inserted = cust1)
let currentScreen = "screen-welcome";
let lastTxn = null;
let lastTxnType = "";

// ===== SCREEN NAVIGATION =====
function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(id);
    if (target) target.classList.add('active');
    currentScreen = id;

    // Auto-populate screens
    if (id === "screen-balance") populateBalance();
    if (id === "screen-ministatement") populateMiniStatement();
}

function startATM() {
    // Insert card for demo customer
    try {
        atmMachine.insertCard("4111111111111234", currentCustomer);
        showScreen("screen-pin");
        pinBuffer = "";
        updatePinDisplay();
        document.getElementById("pin-error").textContent = "";
        document.getElementById("attempts-msg").textContent = "";
    } catch (e) {
        alert(e.message);
    }
}

function exitATM() {
    showScreen("screen-thankyou");
    setTimeout(() => {
        atmMachine.ejectCard();
    }, 500);
}

function resetATM() {
    pinBuffer = "";
    atmMachine.ejectCard();
    lastTxn = null;
    showScreen("screen-welcome");
}

// ===== PIN LOGIC =====
function pinKey(digit) {
    if (pinBuffer.length < 4) {
        pinBuffer += digit;
        updatePinDisplay();
    }
}

function pinClear() {
    pinBuffer = pinBuffer.slice(0, -1);
    updatePinDisplay();
}

function updatePinDisplay() {
    for (let i = 1; i <= 4; i++) {
        const el = document.getElementById("d" + i);
        if (pinBuffer.length >= i) el.classList.add("filled");
        else el.classList.remove("filled");
    }
}

function pinSubmit() {
    if (pinBuffer.length < 4) {
        document.getElementById("pin-error").textContent = "Please enter all 4 digits.";
        return;
    }
    try {
        atmMachine.verifyPIN(pinBuffer);
        document.getElementById("pin-error").textContent = "";
        document.getElementById("attempts-msg").textContent = "";
        showScreen("screen-menu");
    } catch (e) {
        pinBuffer = "";
        updatePinDisplay();
        if (e.name === "CardBlockedError") {
            document.getElementById("pin-error").textContent = "❌ Card BLOCKED. Please visit branch.";
            document.getElementById("attempts-msg").textContent = "";
        } else {
            document.getElementById("pin-error").textContent = e.message;
            const left = atmMachine.currentCard ? 3 - atmMachine.currentCard.failedAttempts : 0;
            document.getElementById("attempts-msg").textContent = `Attempts remaining: ${Math.max(0, left)}`;
        }
    }
}

// ===== BALANCE =====
function populateBalance() {
    const acc = atmMachine.currentAccount;
    document.getElementById("balance-display").textContent = `Rs. ${acc.balance.toLocaleString()}`;
    document.getElementById("balance-acc-num").textContent = `Account: ${acc.maskedAccount}`;
}

// ===== FAST CASH =====
function doFastCash(amount) {
    document.getElementById("fastcash-error").textContent = "";
    try {
        const txn = atmMachine.currentAccount.withdraw(amount);
        atmMachine.dispense(amount);
        lastTxn = txn;
        lastTxnType = "WITHDRAWAL";
        animateCashDispense();
        showCashNotification(txn, `-Rs. ${amount.toLocaleString()}`);
    } catch (e) {
        document.getElementById("fastcash-error").textContent = "❌ " + e.message;
    }
}

// ===== WITHDRAW =====
function doWithdraw() {
    document.getElementById("withdraw-error").textContent = "";
    const amtEl = document.getElementById("withdraw-amount");
    const amount = parseFloat(amtEl.value);
    if (!amount || amount <= 0) {
        document.getElementById("withdraw-error").textContent = "Please enter a valid amount.";
        return;
    }
    try {
        const txn = atmMachine.currentAccount.withdraw(amount);
        atmMachine.dispense(amount);
        lastTxn = txn;
        lastTxnType = "WITHDRAWAL";
        amtEl.value = "";
        animateCashDispense();
        showCashNotification(txn, `-Rs. ${amount.toLocaleString()}`);
    } catch (e) {
        document.getElementById("withdraw-error").textContent = "❌ " + e.message;
    }
}

function getSelectedAccountType() {
    const selected = document.querySelector('input[name="account-type"]:checked');
    if (selected && selected.value) return selected.value;

    const acc = atmMachine && atmMachine.currentAccount;
    if (acc && acc.type) {
        const type = String(acc.type).toUpperCase();
        if (type === 'CURRENT') return 'Current Account';
        if (type === 'SAVINGS') return 'Savings Account';
        return type.replace('_', ' ');
    }

    return 'Default Account';
}

// ===== DEPOSIT =====
function doDeposit() {
    document.getElementById("deposit-error").textContent = "";
    const amtEl = document.getElementById("deposit-amount");
    const amount = parseFloat(amtEl.value);
    if (!amount || amount <= 0) {
        document.getElementById("deposit-error").textContent = "Please enter a valid amount.";
        return;
    }
    try {
        const txn = atmMachine.currentAccount.deposit(amount);
        lastTxn = txn;
        lastTxnType = "DEPOSIT";
        const accountType = getSelectedAccountType();
        amtEl.value = "";
        document.getElementById("txn-amount-display").dataset.accountType = accountType;
        showTxnResult(txn, `+Rs. ${amount.toLocaleString()}`);
    } catch (e) {
        document.getElementById("deposit-error").textContent = "❌ " + e.message;
    }
}

// ===== CHANGE PIN =====
function changePIN() {
    const newPin = document.getElementById("new-pin").value;
    const confirmPin = document.getElementById("confirm-pin").value;
    const errEl = document.getElementById("pin-change-error");
    errEl.textContent = "";

    if (!/^\d{4}$/.test(newPin)) { errEl.textContent = "PIN must be exactly 4 digits."; return; }
    if (newPin !== confirmPin) { errEl.textContent = "PINs do not match."; return; }

    try {
        atmMachine.currentAccount.changePIN(newPin);
        document.getElementById("new-pin").value = "";
        document.getElementById("confirm-pin").value = "";
        errEl.style.color = "#2e7d32";
        errEl.textContent = "✓ PIN changed successfully!";
        setTimeout(() => { errEl.style.color = "#c0392b"; errEl.textContent = ""; showScreen("screen-menu"); }, 1800);
    } catch (e) {
        errEl.textContent = "❌ " + e.message;
    }
}

// ===== MINI STATEMENT =====
function populateMiniStatement() {
    const acc = atmMachine.currentAccount;
    document.getElementById("stmt-acc-num").textContent = `Account: ${acc.maskedAccount} | ${acc.holderName}`;
    document.getElementById("stmt-balance").textContent = `Rs. ${acc.balance.toLocaleString()}`;
    const tbody = document.getElementById("stmt-body");
    tbody.innerHTML = "";
    const txns = acc.getMiniStatement();
    if (txns.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#999;padding:14px">No transactions yet</td></tr>';
        return;
    }
    txns.forEach(txn => {
        const f = txn.getFormatted();
        const isCredit = f.amount.startsWith("+");
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${f.date}</td><td>${f.type}</td><td class="${isCredit ? 'amt-credit' : 'amt-debit'}">${f.amount}</td>`;
        tbody.appendChild(tr);
    });
}

// ===== TRANSACTION RESULT =====
function showCashNotification(txn, amountStr) {
    const f = txn.getFormatted();
    const accountType = getSelectedAccountType();
    const debitText = `Amount debited: ${amountStr}`;
    document.getElementById("cash-amount-display").textContent = debitText;
    document.getElementById("cash-balance-display").textContent = `Available Balance: Rs. ${atmMachine.currentAccount.balance.toLocaleString()} • Account Type: ${accountType}`;
    document.getElementById("txn-id-display").textContent = `Txn ID: ${f.id}`;
    document.getElementById("txn-amount-display").textContent = `${debitText} • ${accountType}`;
    document.getElementById("txn-balance-display").textContent = `New Balance: Rs. ${atmMachine.currentAccount.balance.toLocaleString()} • Account Type: ${accountType}`;
    showScreen("screen-cash-notification");
}

function showTxnResult(txn, amountStr) {
    const f = txn.getFormatted();
    const accountType = getSelectedAccountType();
    document.getElementById("txn-id-display").textContent = `Txn ID: ${f.id}`;
    document.getElementById("txn-amount-display").textContent = `${amountStr} • ${accountType}`;
    document.getElementById("txn-balance-display").textContent = `New Balance: Rs. ${atmMachine.currentAccount.balance.toLocaleString()} • Account Type: ${accountType}`;
    showScreen("screen-slip-question");
}

// ===== RECEIPT =====
function showReceipt() {
    showScreen("screen-receipt-loading");
    setTimeout(() => {
        buildReceipt();
        showScreen("screen-receipt");
    }, 2200);
}

function buildReceipt() {
    if (!lastTxn) return;
    const acc = atmMachine.currentAccount;
    const f = lastTxn.getFormatted();
    const accountType = getSelectedAccountType();
    const now = new Date();
    const timeStr = now.toLocaleString();

    document.getElementById("receipt-body").innerHTML = `
    <div style="margin-bottom:8px">
      <div>Date/Time: ${timeStr}</div>
      <div>Account: ${acc.maskedAccount}</div>
      <div>Name: ${acc.holderName}</div>
      <div>Account Type: <strong>${accountType}</strong></div>
      <div style="margin-top:8px; border-top:1px dashed #ccc; padding-top:8px">
        Transaction: <strong>${f.type}</strong><br>
        Txn ID: <strong>${f.id}</strong><br>
        Amount: <strong>${f.amount}</strong><br>
        Balance: <strong>Rs. ${acc.balance.toLocaleString()}</strong>
      </div>
    </div>
  `;
}

function printSlip(type) {
    if (type === "balance") {
        const acc = atmMachine.currentAccount;
        const now = new Date().toLocaleString();
        document.getElementById("receipt-body").innerHTML = `
      <div>
        <div>Date: ${now}</div>
        <div>Account: ${acc.maskedAccount}</div>
        <div>Name: ${acc.holderName}</div>
        <div style="margin-top:8px;border-top:1px dashed #ccc;padding-top:8px">
          <strong>BALANCE INQUIRY</strong><br>
          Available Balance:<br>
          <strong style="font-size:1.2em">Rs. ${acc.balance.toLocaleString()}</strong>
        </div>
      </div>`;
        showScreen("screen-receipt-loading");
        setTimeout(() => showScreen("screen-receipt"), 2200);
    } else if (type === "statement") {
        showReceiptLoading(() => {
            const acc = atmMachine.currentAccount;
            const txns = acc.getMiniStatement();
            let rows = txns.map(t => { const f = t.getFormatted(); return `${f.date}  ${f.type.padEnd(14)}  ${f.amount}`; }).join("\n");
            document.getElementById("receipt-body").innerHTML = `<pre style="font-size:0.75em;white-space:pre-wrap">${rows}\n\nBalance: Rs. ${acc.balance.toLocaleString()}</pre>`;
            showScreen("screen-receipt");
        });
    }
}

function showReceiptLoading(callback) {
    showScreen("screen-receipt-loading");
    setTimeout(callback, 2200);
}

// ===== ANIMATIONS =====
function animateCashDispense() {
    const hole = document.getElementById("cash-hole");
    if (!hole) return;
    hole.classList.remove("cash-dispensing");
    void hole.offsetWidth;
    hole.classList.add("cash-dispensing");
    setTimeout(() => hole.classList.remove("cash-dispensing"), 1200);
}

// ===== INIT =====
window.addEventListener('DOMContentLoaded', () => {
    // Auto-insert card and go straight to PIN screen
    atmMachine.insertCard("4111111111111234", currentCustomer);
    showScreen("screen-pin");
    pinBuffer = "";
    updatePinDisplay();
});