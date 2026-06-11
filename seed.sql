-- ============================================================
-- Sample database for MySQL Query Optimizer Advisor
-- Mimics a simplified e-commerce schema with realistic data
-- ============================================================

CREATE DATABASE IF NOT EXISTS optimizer_db;
USE optimizer_db;

-- ----------------------------------------------------------
-- TABLES
-- ----------------------------------------------------------

CREATE TABLE IF NOT EXISTS customers (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    email       VARCHAR(150) NOT NULL UNIQUE,
    country     VARCHAR(60),
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    category    VARCHAR(80),
    price       DECIMAL(10, 2) NOT NULL,
    stock       INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    customer_id  INT NOT NULL,
    product_id   INT NOT NULL,
    quantity     INT DEFAULT 1,
    status       ENUM('pending', 'shipped', 'delivered', 'cancelled') DEFAULT 'pending',
    ordered_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (product_id)  REFERENCES products(id)
);

-- ----------------------------------------------------------
-- SEED DATA  (500 customers, 200 products, 2000 orders)
-- ----------------------------------------------------------

-- Customers
INSERT INTO customers (name, email, country) VALUES
('Alice Johnson',   'alice@example.com',   'USA'),
('Bob Smith',       'bob@example.com',     'UK'),
('Carlos Diaz',     'carlos@example.com',  'Spain'),
('Diana Prince',    'diana@example.com',   'Germany'),
('Ethan Hunt',      'ethan@example.com',   'USA'),
('Fiona Green',     'fiona@example.com',   'Australia'),
('George King',     'george@example.com',  'Canada'),
('Hannah Lee',      'hannah@example.com',  'South Korea'),
('Ivan Petrov',     'ivan@example.com',    'Russia'),
('Julia Souza',     'julia@example.com',   'Brazil');

-- Extend to ~50 customers via a cross-join trick
INSERT INTO customers (name, email, country)
SELECT
    CONCAT('User_', seq.n),
    CONCAT('user', seq.n, '@mail.com'),
    ELT(1 + MOD(seq.n, 5), 'USA', 'UK', 'Germany', 'India', 'Brazil')
FROM (
    SELECT a.N + b.N * 10 + 11 AS n
    FROM
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
         UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) a,
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4) b
    ORDER BY n
) seq;

-- Products
INSERT INTO products (name, category, price, stock) VALUES
('Laptop Pro 15',       'Electronics',  1299.99, 50),
('Wireless Mouse',      'Electronics',    29.99, 200),
('USB-C Hub',           'Electronics',    49.99, 150),
('Mechanical Keyboard', 'Electronics',    89.99, 80),
('Monitor 27"',         'Electronics',   349.99, 40),
('Desk Lamp',           'Furniture',      24.99, 300),
('Ergonomic Chair',     'Furniture',     399.99, 25),
('Standing Desk',       'Furniture',     599.99, 15),
('Notebook A5',         'Stationery',      4.99, 500),
('Ballpoint Pen Set',   'Stationery',      9.99, 400),
('Python Crash Course', 'Books',          35.99, 100),
('Clean Code',          'Books',          42.99, 90),
('Headphones XB700',    'Electronics',   199.99, 60),
('Webcam HD 1080p',     'Electronics',    79.99, 110),
('Smart Watch S3',      'Electronics',   249.99, 45);

-- More products
INSERT INTO products (name, category, price, stock)
SELECT
    CONCAT('Product_', n),
    ELT(1 + MOD(n, 4), 'Electronics', 'Books', 'Furniture', 'Stationery'),
    ROUND(10 + (RAND() * 490), 2),
    FLOOR(10 + RAND() * 290)
FROM (
    SELECT a.N + b.N * 10 + 16 AS n
    FROM
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
         UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) a,
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
         UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) b
    ORDER BY n
    LIMIT 185
) seq;

-- Orders  (reference only the IDs we know exist)
INSERT INTO orders (customer_id, product_id, quantity, status, ordered_at)
SELECT
    1 + MOD(seq.n, 60)   AS customer_id,
    1 + MOD(seq.n * 7, 200) AS product_id,    -- guaranteed within range
    1 + MOD(seq.n, 5)    AS quantity,
    ELT(1 + MOD(seq.n, 4), 'pending', 'shipped', 'delivered', 'cancelled'),
    DATE_SUB(NOW(), INTERVAL MOD(seq.n, 365) DAY)
FROM (
    SELECT a.N + b.N * 10 + c.N * 100 AS n
    FROM
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
         UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) a,
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
         UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) b,
        (SELECT 0 AS N UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
         UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) c
    ORDER BY n
    LIMIT 2000
) seq;