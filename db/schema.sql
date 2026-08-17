CREATE DATABASE IF NOT EXISTS atm_system;
USE atm_system;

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

INSERT INTO customers (customer_id, name, phone, email)
SELECT 'C001', 'Ali Hassan', '0300-1234567', 'ali@email.com'
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE customer_id='C001');

INSERT INTO customers (customer_id, name, phone, email)
SELECT 'C002', 'Sara Khan', '0321-9876543', 'sara@email.com'
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE customer_id='C002');

INSERT INTO accounts (account_number, customer_id, holder_name, type, balance, pin, status, daily_withdrawn, daily_date)
SELECT '10001234', id, 'Ali Hassan', 'SAVINGS', 75000, '6331', 'ACTIVE', 0, CURDATE()
FROM customers WHERE customer_id='C001'
ON DUPLICATE KEY UPDATE holder_name=VALUES(holder_name), type=VALUES(type), balance=VALUES(balance), pin=VALUES(pin), status=VALUES(status);

INSERT INTO accounts (account_number, customer_id, holder_name, type, balance, pin, status, daily_withdrawn, daily_date)
SELECT '10005678', id, 'Sara Khan', 'CURRENT', 120000, '5678', 'ACTIVE', 0, CURDATE()
FROM customers WHERE customer_id='C002'
ON DUPLICATE KEY UPDATE holder_name=VALUES(holder_name), type=VALUES(type), balance=VALUES(balance), pin=VALUES(pin), status=VALUES(status);

INSERT INTO cards (card_number, account_id, status, failed_attempts)
SELECT '4111111111111234', a.id, 'ACTIVE', 0
FROM accounts a JOIN customers c ON c.id = a.customer_id
WHERE c.customer_id='C001'
ON DUPLICATE KEY UPDATE status=VALUES(status), failed_attempts=VALUES(failed_attempts);

INSERT INTO cards (card_number, account_id, status, failed_attempts)
SELECT '4111111111115678', a.id, 'ACTIVE', 0
FROM accounts a JOIN customers c ON c.id = a.customer_id
WHERE c.customer_id='C002'
ON DUPLICATE KEY UPDATE status=VALUES(status), failed_attempts=VALUES(failed_attempts);
