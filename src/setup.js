#!/usr/bin/env node

import { initializeDatabases, query, closeDatabases } from './config/database.js';
import chalk from 'chalk';
import dotenv from 'dotenv';

dotenv.config();

const analyticsSchema = `
-- Analytics Database Schema
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  subscription_type VARCHAR(50) DEFAULT 'free',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_login TIMESTAMP,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  event_type VARCHAR(100) NOT NULL,
  event_data JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS metrics (
  id SERIAL PRIMARY KEY,
  metric_name VARCHAR(100) NOT NULL,
  metric_value DECIMAL(10,2),
  metric_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

const sessionSchema = `
-- Session Database Schema
CREATE TABLE IF NOT EXISTS user_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  session_token VARCHAR(255) UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS chat_conversations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER REFERENCES chat_conversations(id),
  message_type VARCHAR(50) NOT NULL, -- 'user' or 'assistant'
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

const knowledgeSchema = `
-- Knowledge Database Schema
CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  document_type VARCHAR(100),
  source VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS embeddings (
  id SERIAL PRIMARY KEY,
  document_id INTEGER REFERENCES documents(id),
  embedding_vector FLOAT8[],
  chunk_text TEXT,
  chunk_index INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS insights (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  insight_type VARCHAR(100),
  confidence_score DECIMAL(3,2),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

const anonymizeSchema = `
-- Anonymize Database Schema
CREATE TABLE IF NOT EXISTS anonymized_users (
  id SERIAL PRIMARY KEY,
  original_user_id INTEGER NOT NULL,
  anonymized_id VARCHAR(255) UNIQUE NOT NULL,
  anonymization_method VARCHAR(100),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS data_masking_rules (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  column_name VARCHAR(255) NOT NULL,
  masking_type VARCHAR(100) NOT NULL, -- 'hash', 'encrypt', 'tokenize', 'redact'
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS anonymization_logs (
  id SERIAL PRIMARY KEY,
  operation_type VARCHAR(100) NOT NULL,
  table_affected VARCHAR(255),
  records_processed INTEGER,
  status VARCHAR(50) DEFAULT 'completed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

const sampleData = {
  analytics: [
    `INSERT INTO users (email, name, subscription_type, last_login) VALUES 
      ('john@example.com', 'John Doe', 'premium', NOW() - INTERVAL '1 day'),
      ('jane@example.com', 'Jane Smith', 'free', NOW() - INTERVAL '2 days'),
      ('bob@example.com', 'Bob Johnson', 'premium', NOW() - INTERVAL '3 hours'),
      ('alice@example.com', 'Alice Brown', 'free', NOW() - INTERVAL '1 week')`,
    
    `INSERT INTO events (user_id, event_type, event_data) VALUES 
      (1, 'login', '{"ip": "192.168.1.1", "device": "desktop"}'),
      (2, 'page_view', '{"page": "/dashboard", "duration": 120}'),
      (3, 'purchase', '{"amount": 29.99, "product": "premium_upgrade"}'),
      (1, 'logout', '{"session_duration": 3600}')`,
    
    `INSERT INTO metrics (metric_name, metric_value, metric_date) VALUES 
      ('daily_active_users', 150, CURRENT_DATE),
      ('revenue', 1250.50, CURRENT_DATE),
      ('conversion_rate', 3.2, CURRENT_DATE),
      ('churn_rate', 2.1, CURRENT_DATE)`
  ],
  
  session: [
    `INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES 
      (1, 'sess_abc123', NOW() + INTERVAL '1 day'),
      (2, 'sess_def456', NOW() + INTERVAL '2 hours'),
      (3, 'sess_ghi789', NOW() + INTERVAL '1 day')`,
    
    `INSERT INTO chat_conversations (user_id, title) VALUES 
      (1, 'Getting Started with AI'),
      (2, 'Database Questions'),
      (3, 'Technical Support')`,
    
    `INSERT INTO chat_messages (conversation_id, message_type, content) VALUES 
      (1, 'user', 'How do I get started with your AI assistant?'),
      (1, 'assistant', 'Welcome! I can help you query your databases using natural language.'),
      (2, 'user', 'What tables are available in my analytics database?'),
      (2, 'assistant', 'You have users, events, and metrics tables in your analytics database.')`
  ],
  
  knowledge: [
    `INSERT INTO documents (title, content, document_type, source) VALUES 
      ('User Guide', 'This is a comprehensive guide for using the AI assistant...', 'guide', 'internal'),
      ('API Documentation', 'Complete API reference for developers...', 'documentation', 'internal'),
      ('FAQ', 'Frequently asked questions and answers...', 'faq', 'support')`,
    
    `INSERT INTO insights (title, content, insight_type, confidence_score) VALUES 
      ('User Engagement Pattern', 'Premium users are 3x more likely to use advanced features', 'behavioral', 0.85),
      ('Revenue Trend', 'Monthly recurring revenue has grown 15% over the last quarter', 'financial', 0.92),
      ('Feature Usage', 'Natural language queries are the most popular feature', 'product', 0.78)`
  ],
  
  anonymize: [
    `INSERT INTO anonymized_users (original_user_id, anonymized_id, anonymization_method) VALUES 
      (1, 'anon_user_001', 'hash'),
      (2, 'anon_user_002', 'hash'),
      (3, 'anon_user_003', 'hash'),
      (4, 'anon_user_004', 'hash')`,
    
    `INSERT INTO data_masking_rules (table_name, column_name, masking_type) VALUES 
      ('users', 'email', 'hash'),
      ('users', 'name', 'tokenize'),
      ('chat_messages', 'content', 'redact'),
      ('documents', 'content', 'encrypt')`,
    
    `INSERT INTO anonymization_logs (operation_type, table_affected, records_processed) VALUES 
      ('anonymize_users', 'users', 4),
      ('mask_emails', 'users', 4),
      ('tokenize_names', 'users', 4)`
  ]
};

async function createSchema(dbName, schema) {
  try {
    console.log(chalk.blue(`📋 Creating schema for ${dbName} database...`));
    await query(dbName, schema);
    console.log(chalk.green(`✅ Schema created for ${dbName} database`));
  } catch (error) {
    console.error(chalk.red(`❌ Failed to create schema for ${dbName}:`), error.message);
    throw error;
  }
}

async function insertSampleData(dbName, queries) {
  try {
    console.log(chalk.blue(`📊 Inserting sample data into ${dbName} database...`));
    
    for (const insertQuery of queries) {
      await query(dbName, insertQuery);
    }
    
    console.log(chalk.green(`✅ Sample data inserted into ${dbName} database`));
  } catch (error) {
    console.error(chalk.red(`❌ Failed to insert sample data into ${dbName}:`), error.message);
    throw error;
  }
}

async function setupDatabases() {
  try {
    console.log(chalk.cyan('🚀 Setting up PostgreSQL databases...\n'));

    // Initialize database connections
    const dbSuccess = await initializeDatabases();
    if (!dbSuccess) {
      throw new Error('Failed to connect to databases');
    }

    // Create schemas
    await createSchema('privatedata', analyticsSchema);
    await createSchema('session', sessionSchema);
    await createSchema('knowledge', knowledgeSchema);
    await createSchema('anonymize', anonymizeSchema);

    console.log('');

    // Insert sample data
    await insertSampleData('privatedata', sampleData.analytics);
    await insertSampleData('session', sampleData.session);
    await insertSampleData('knowledge', sampleData.knowledge);
    await insertSampleData('anonymize', sampleData.anonymize);

    console.log(chalk.green.bold('\n🎉 Database setup completed successfully!'));
    console.log(chalk.yellow('You can now run: npm start'));

  } catch (error) {
    console.error(chalk.red.bold('\n❌ Database setup failed:'), error.message);
    process.exit(1);
  } finally {
    await closeDatabases();
  }
}

// Run setup
setupDatabases();
