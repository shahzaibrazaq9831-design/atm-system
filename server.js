require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

const app = express();
const PORT = process.env.PORT || 3000;

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'atm_system',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function getTxnId() {
  return 'TXN-' + Math.floor(10000 + Math.random() * 90000);
}

async function initDatabase() {
  try {
    const connection = await pool.getConnection();
    await connection.query(`
      CREATE TABLE IF NOT EXISTS customers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        customer_id VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        phone VARCHAR(20),
        email VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        account_number VARCHAR(20) UNIQUE NOT NULL,
        customer_id INT NOT NULL,
        holder_name VARCHAR(100) NOT NULL,
        type ENUM('SAVINGS', 'CURRENT') NOT NULL,
        balance DECIMAL(12,2) NOT NULL DEFAULT 0,
        pin VARCHAR(10) NOT NULL,
        status ENUM('ACTIVE', 'INACTIVE') DEFAULT 'ACTIVE',
        daily_withdrawn DECIMAL(12,2) NOT NULL DEFAULT 0,
        daily_date DATE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id)
      );

      CREATE TABLE IF NOT EXISTS cards (
        id INT AUTO_INCREMENT PRIMARY KEY,
        card_number VARCHAR(20) UNIQUE NOT NULL,
        account_id INT NOT NULL,
        status ENUM('ACTIVE', 'BLOCKED') DEFAULT 'ACTIVE',
        failed_attempts INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (account_id) REFERENCES accounts(id)
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        account_id INT NOT NULL,
        type ENUM('WITHDRAWAL', 'DEPOSIT', 'TRANSFER_IN', 'TRANSFER_OUT') NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        balance_after DECIMAL(12,2) NOT NULL,
        txn_id VARCHAR(50) UNIQUE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (account_id) REFERENCES accounts(id)
      );
    `);

    await connection.query(`
      INSERT INTO customers (customer_id, name, phone, email)
      SELECT 'C001', 'Ali Hassan', '0300-1234567', 'ali@email.com'
      WHERE NOT EXISTS (SELECT 1 FROM customers WHERE customer_id='C001');
    `);

    await connection.query(`
      INSERT INTO customers (customer_id, name, phone, email)
      SELECT 'C002', 'Sara Khan', '0321-9876543', 'sara@email.com'
      WHERE NOT EXISTS (SELECT 1 FROM customers WHERE customer_id='C002');
    `);

    await connection.query(`
      INSERT INTO accounts (account_number, customer_id, holder_name, type, balance, pin, status, daily_withdrawn, daily_date)
      SELECT '10001234', id, 'Ali Hassan', 'SAVINGS', 75000, '6331', 'ACTIVE', 0, CURDATE()
      FROM customers WHERE customer_id='C001'
      ON DUPLICATE KEY UPDATE holder_name=VALUES(holder_name), type=VALUES(type), balance=VALUES(balance), pin=VALUES(pin), status=VALUES(status);
    `);

    await connection.query(`
      INSERT INTO accounts (account_number, customer_id, holder_name, type, balance, pin, status, daily_withdrawn, daily_date)
      SELECT '10005678', id, 'Sara Khan', 'CURRENT', 120000, '5678', 'ACTIVE', 0, CURDATE()
      FROM customers WHERE customer_id='C002'
      ON DUPLICATE KEY UPDATE holder_name=VALUES(holder_name), type=VALUES(type), balance=VALUES(balance), pin=VALUES(pin), status=VALUES(status);
    `);

    await connection.query(`
      INSERT INTO cards (card_number, account_id, status, failed_attempts)
      SELECT '4111111111111234', a.id, 'ACTIVE', 0
      FROM accounts a JOIN customers c ON c.id = a.customer_id
      WHERE c.customer_id='C001'
      ON DUPLICATE KEY UPDATE status=VALUES(status), failed_attempts=VALUES(failed_attempts);
    `);

    await connection.query(`
      INSERT INTO cards (card_number, account_id, status, failed_attempts)
      SELECT '4111111111115678', a.id, 'ACTIVE', 0
      FROM accounts a JOIN customers c ON c.id = a.customer_id
      WHERE c.customer_id='C002'
      ON DUPLICATE KEY UPDATE status=VALUES(status), failed_attempts=VALUES(failed_attempts);
    `);

    connection.release();
    console.log('Database initialized successfully.');
  } catch (error) {
    console.warn('Database init skipped: MySQL server not reachable yet.');
    console.warn(error.message);
  }
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', app: 'Meezan ATM API' });
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { cardNumber, pin } = req.body || {};
    if (!cardNumber || !pin) {
      return res.status(400).json({ error: 'Card number and PIN are required.' });
    }

    const [rows] = await pool.query(`
      SELECT c.id AS card_id, c.card_number, c.status AS card_status, c.failed_attempts,
             a.id AS account_id, a.account_number, a.holder_name, a.type, a.balance, a.pin, a.status AS account_status,
             cu.id AS customer_id, cu.name, cu.phone, cu.email
      FROM cards c
      JOIN accounts a ON a.id = c.account_id
      JOIN customers cu ON cu.id = a.customer_id
      WHERE c.card_number = ?
    `, [cardNumber]);

    if (!rows.length) {
      return res.status(404).json({ error: 'Card not found.' });
    }

    const card = rows[0];
    if (card.card_status === 'BLOCKED') {
      return res.status(403).json({ error: 'Card is blocked. Please visit the branch.' });
    }

    if (String(pin) !== String(card.pin)) {
      const failedAttempts = Number(card.failed_attempts || 0) + 1;
      if (failedAttempts >= 3) {
        await pool.query('UPDATE cards SET failed_attempts = ?, status = ? WHERE id = ?', [failedAttempts, 'BLOCKED', card.card_id]);
        return res.status(403).json({ error: 'Card blocked after 3 failed attempts.' });
      }
      await pool.query('UPDATE cards SET failed_attempts = ? WHERE id = ?', [failedAttempts, card.card_id]);
      return res.status(401).json({ error: `Incorrect PIN. ${3 - failedAttempts} attempt(s) remaining.` });
    }

    await pool.query('UPDATE cards SET failed_attempts = 0 WHERE id = ?', [card.card_id]);

    return res.json({
      success: true,
      customer: {
        customerId: card.customer_id,
        name: card.name,
        phone: card.phone,
        email: card.email,
      },
      account: {
        id: card.account_id,
        accountNumber: card.account_number,
        holderName: card.holder_name,
        type: card.type,
        balance: Number(card.balance),
        status: card.account_status,
      },
      card: {
        id: card.card_id,
        cardNumber: card.card_number,
        status: 'ACTIVE',
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

app.get('/api/account/:accountNumber', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM accounts WHERE account_number = ?', [req.params.accountNumber]);
    if (!rows.length) return res.status(404).json({ error: 'Account not found.' });
    return res.json({ account: { ...rows[0], balance: Number(rows[0].balance) } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Unable to fetch account.' });
  }
});

app.get('/api/statement/:accountNumber', async (req, res) => {
  try {
    const [accountRows] = await pool.query('SELECT * FROM accounts WHERE account_number = ?', [req.params.accountNumber]);
    if (!accountRows.length) return res.status(404).json({ error: 'Account not found.' });

    const [txnRows] = await pool.query(
      'SELECT * FROM transactions WHERE account_id = ? ORDER BY created_at DESC LIMIT 5',
      [accountRows[0].id]
    );

    return res.json({
      accountNumber: req.params.accountNumber,
      balance: Number(accountRows[0].balance),
      transactions: txnRows.map(txn => ({
        ...txn,
        amount: Number(txn.amount),
        balanceAfter: Number(txn.balance_after),
      })),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Unable to fetch statement.' });
  }
});

app.post('/api/withdraw', async (req, res) => {
  try {
    const { accountNumber, amount } = req.body || {};
    if (!accountNumber || !amount) {
      return res.status(400).json({ error: 'Account number and amount are required.' });
    }

    const parsedAmount = Number(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'Amount must be positive.' });
    }
    if (parsedAmount < 500) {
      return res.status(400).json({ error: 'Minimum withdrawal is Rs. 500.' });
    }

    const [accountRows] = await pool.query('SELECT * FROM accounts WHERE account_number = ?', [accountNumber]);
    if (!accountRows.length) return res.status(404).json({ error: 'Account not found.' });

    const account = accountRows[0];
    const currentBalance = Number(account.balance);
    const maxDaily = 100000;
    const [dailyRows] = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE account_id = ? AND type = "WITHDRAWAL" AND DATE(created_at) = CURDATE()',
      [account.id]
    );

    const todayWithdrawn = Number(dailyRows[0].total || 0);
    if (todayWithdrawn + parsedAmount > maxDaily) {
      return res.status(400).json({ error: `Daily limit exceeded. Maximum daily withdrawal is Rs. ${maxDaily.toLocaleString()} (1 Lac).` });
    }

    if (currentBalance - parsedAmount < 0) {
      return res.status(400).json({ error: 'Insufficient balance.' });
    }

    const newBalance = currentBalance - parsedAmount;
    const txnId = getTxnId();

    await pool.query('UPDATE accounts SET balance = ?, daily_withdrawn = ? WHERE id = ?', [newBalance, todayWithdrawn + parsedAmount, account.id]);
    await pool.query(
      'INSERT INTO transactions (account_id, type, amount, balance_after, txn_id) VALUES (?, ?, ?, ?, ?)',
      [account.id, 'WITHDRAWAL', parsedAmount, newBalance, txnId]
    );

    return res.json({
      success: true,
      transaction: {
        txnId,
        type: 'WITHDRAWAL',
        amount: parsedAmount,
        balanceAfter: newBalance,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Withdrawal failed.' });
  }
});

app.post('/api/deposit', async (req, res) => {
  try {
    const { accountNumber, amount } = req.body || {};
    if (!accountNumber || !amount) {
      return res.status(400).json({ error: 'Account number and amount are required.' });
    }

    const parsedAmount = Number(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'Deposit amount must be positive.' });
    }

    const [rows] = await pool.query('SELECT * FROM accounts WHERE account_number = ?', [accountNumber]);
    if (!rows.length) return res.status(404).json({ error: 'Account not found.' });

    const account = rows[0];
    const newBalance = Number(account.balance) + parsedAmount;
    const txnId = getTxnId();

    await pool.query('UPDATE accounts SET balance = ? WHERE id = ?', [newBalance, account.id]);
    await pool.query(
      'INSERT INTO transactions (account_id, type, amount, balance_after, txn_id) VALUES (?, ?, ?, ?, ?)',
      [account.id, 'DEPOSIT', parsedAmount, newBalance, txnId]
    );

    return res.json({
      success: true,
      transaction: {
        txnId,
        type: 'DEPOSIT',
        amount: parsedAmount,
        balanceAfter: newBalance,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Deposit failed.' });
  }
});

app.post('/api/change-pin', async (req, res) => {
  try {
    const { accountNumber, newPin, confirmPin } = req.body || {};
    if (!accountNumber || !newPin || !confirmPin) {
      return res.status(400).json({ error: 'Account number and PIN values are required.' });
    }
    if (!/^\d{4}$/.test(String(newPin))) {
      return res.status(400).json({ error: 'PIN must be exactly 4 digits.' });
    }
    if (String(newPin) !== String(confirmPin)) {
      return res.status(400).json({ error: 'PINs do not match.' });
    }

    const [rows] = await pool.query('SELECT * FROM accounts WHERE account_number = ?', [accountNumber]);
    if (!rows.length) return res.status(404).json({ error: 'Account not found.' });

    await pool.query('UPDATE accounts SET pin = ? WHERE id = ?', [String(newPin), rows[0].id]);
    return res.json({ success: true, message: 'PIN changed successfully.' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'PIN update failed.' });
  }
});

app.get('/api/summary/:accountNumber', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM accounts WHERE account_number = ?', [req.params.accountNumber]);
    if (!rows.length) return res.status(404).json({ error: 'Account not found.' });
    return res.json({
      accountNumber: rows[0].account_number,
      holderName: rows[0].holder_name,
      type: rows[0].type,
      balance: Number(rows[0].balance),
      status: rows[0].status,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Summary fetch failed.' });
  }
});

app.listen(PORT, async () => {
  console.log(`ATM backend running on http://localhost:${PORT}`);
  await initDatabase();
});
