import { getPool } from '../config/database.js';
import chalk from 'chalk';

/**
 * Anonymized Email Schema for knowledge_db
 * Contains anonymized versions of emails for AI analysis
 */
export class AnonymizedEmailSchema {
  constructor() {
    this.knowledgePool = getPool('knowledge');
  }

  /**
   * Initialize anonymized email tables in knowledge database
   */
  async initialize() {
    try {
      console.log(chalk.blue('📋 Creating anonymized email tables in knowledge database...'));
      
      // Create anonymized emails table
      await this.knowledgePool.query(`
        CREATE TABLE IF NOT EXISTS anonymized_emails (
          id SERIAL PRIMARY KEY,
          original_email_id VARCHAR(255) NOT NULL,
          thread_id VARCHAR(255),
          subject TEXT,
          anonymized_subject TEXT,
          sender_email VARCHAR(255),
          anonymized_sender VARCHAR(255),
          anonymized_sender_email VARCHAR(255),
          recipient_emails TEXT[],
          anonymized_recipients TEXT[],
          anonymized_recipient_emails TEXT[],
          body TEXT,
          anonymized_body TEXT,
          snippet TEXT,
          anonymized_snippet TEXT,
          labels TEXT[],
          received_date TIMESTAMP,
          is_read BOOLEAN DEFAULT false,
          is_important BOOLEAN DEFAULT false,
          has_attachments BOOLEAN DEFAULT false,
          is_replied_to BOOLEAN DEFAULT false,
          email_type VARCHAR(20) DEFAULT 'received',
          anonymization_version VARCHAR(50) DEFAULT '1.0',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(original_email_id)
        )
      `);

      // Add missing columns for existing tables (migrations)
      try {
        await this.knowledgePool.query(`
          ALTER TABLE anonymized_emails 
          ADD COLUMN IF NOT EXISTS is_replied_to BOOLEAN DEFAULT false
        `);
      } catch (error) {
        // Column might already exist, ignore error
        console.log(chalk.yellow('ℹ️  Column is_replied_to already exists or migration not needed'));
      }

      try {
        await this.knowledgePool.query(`
          ALTER TABLE anonymized_emails 
          ADD COLUMN IF NOT EXISTS email_type VARCHAR(20) DEFAULT 'received'
        `);
      } catch (error) {
        // Column might already exist, ignore error
        console.log(chalk.yellow('ℹ️  Column email_type already exists or migration not needed'));
      }

      // Create indexes for better search performance
      await this.knowledgePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymized_emails_subject 
        ON anonymized_emails USING gin(to_tsvector('english', anonymized_subject))
      `);

      await this.knowledgePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymized_emails_body 
        ON anonymized_emails USING gin(to_tsvector('english', anonymized_body))
      `);

      await this.knowledgePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymized_emails_snippet 
        ON anonymized_emails USING gin(to_tsvector('english', anonymized_snippet))
      `);

      await this.knowledgePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymized_emails_sender 
        ON anonymized_emails (anonymized_sender)
      `);

      await this.knowledgePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymized_emails_date 
        ON anonymized_emails (received_date DESC)
      `);

      // Create anonymized email analytics table for AI insights
      await this.knowledgePool.query(`
        CREATE TABLE IF NOT EXISTS email_analytics (
          id SERIAL PRIMARY KEY,
          anonymized_email_id INTEGER REFERENCES anonymized_emails(id),
          sentiment_score DECIMAL(3,2),
          topic_category VARCHAR(100),
          urgency_level VARCHAR(20),
          entity_count INTEGER DEFAULT 0,
          word_count INTEGER DEFAULT 0,
          ai_summary TEXT,
          ai_insights JSONB,
          processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      console.log(chalk.green('✅ Anonymized email tables created successfully in knowledge database'));
      return true;
    } catch (error) {
      console.error(chalk.red('❌ Failed to initialize anonymized email tables:'), error.message);
      return false;
    }
  }

  /**
   * Store anonymized email in knowledge database
   */
  async storeAnonymizedEmail(originalEmail, anonymizedData) {
    try {
      const result = await this.knowledgePool.query(`
        INSERT INTO anonymized_emails (
          original_email_id, thread_id, subject, anonymized_subject,
          sender_email, anonymized_sender, anonymized_sender_email, recipient_emails, anonymized_recipients,
          anonymized_recipient_emails, body, anonymized_body, snippet, anonymized_snippet,
          labels, received_date, is_read, is_important, has_attachments, is_replied_to, email_type
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
        ON CONFLICT (original_email_id) 
        DO UPDATE SET
          anonymized_subject = EXCLUDED.anonymized_subject,
          anonymized_sender = EXCLUDED.anonymized_sender,
          anonymized_sender_email = EXCLUDED.anonymized_sender_email,
          anonymized_recipients = EXCLUDED.anonymized_recipients,
          anonymized_recipient_emails = EXCLUDED.anonymized_recipient_emails,
          anonymized_body = EXCLUDED.anonymized_body,
          anonymized_snippet = EXCLUDED.anonymized_snippet,
          updated_at = CURRENT_TIMESTAMP
        RETURNING id
      `, [
        originalEmail.message_id,
        originalEmail.thread_id,
        originalEmail.subject,
        anonymizedData.subject,
        originalEmail.sender_email,
        anonymizedData.sender,
        anonymizedData.sender_email,
        originalEmail.recipient_emails,
        anonymizedData.recipients,
        anonymizedData.recipient_emails,
        originalEmail.body,
        anonymizedData.body,
        originalEmail.snippet,
        anonymizedData.snippet,
        originalEmail.labels,
        originalEmail.received_date,
        originalEmail.is_read,
        originalEmail.is_important,
        originalEmail.has_attachments,
        originalEmail.is_replied_to,
        anonymizedData.email_type
      ]);

      return result.rows[0].id;
    } catch (error) {
      console.error(chalk.red('❌ Failed to store anonymized email:'), error.message);
      throw error;
    }
  }

  /**
   * Search anonymized emails (AI-safe)
   */
  async searchAnonymizedEmails(query, limit = 50) {
    try {
      const result = await this.knowledgePool.query(`
        SELECT 
          id, original_email_id, anonymized_subject, anonymized_sender,
          anonymized_snippet, received_date, labels
        FROM anonymized_emails
        WHERE 
          to_tsvector('english', anonymized_subject || ' ' || anonymized_body || ' ' || anonymized_snippet) 
          @@ plainto_tsquery('english', $1)
        ORDER BY received_date DESC
        LIMIT $2
      `, [query, limit]);

      return result.rows;
    } catch (error) {
      console.error(chalk.red('❌ Failed to search anonymized emails:'), error.message);
      return [];
    }
  }

  /**
   * Get anonymized email by ID
   */
  async getAnonymizedEmail(id) {
    try {
      const result = await this.knowledgePool.query(`
        SELECT * FROM anonymized_emails WHERE id = $1
      `, [id]);

      return result.rows[0] || null;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get anonymized email:'), error.message);
      return null;
    }
  }

  /**
   * Get recent anonymized emails
   */
  async getRecentAnonymizedEmails(limit = 20) {
    try {
      const result = await this.knowledgePool.query(`
        SELECT 
          id, original_email_id, anonymized_subject, anonymized_sender,
          anonymized_snippet, received_date, labels, is_read, is_important
        FROM anonymized_emails
        ORDER BY received_date DESC
        LIMIT $1
      `, [limit]);

      return result.rows;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get recent anonymized emails:'), error.message);
      return [];
    }
  }

  /**
   * Store AI analytics for anonymized email
   */
  async storeEmailAnalytics(anonymizedEmailId, analytics) {
    try {
      await this.knowledgePool.query(`
        INSERT INTO email_analytics (
          anonymized_email_id, sentiment_score, topic_category, urgency_level,
          entity_count, word_count, ai_summary, ai_insights
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (anonymized_email_id) 
        DO UPDATE SET
          sentiment_score = EXCLUDED.sentiment_score,
          topic_category = EXCLUDED.topic_category,
          urgency_level = EXCLUDED.urgency_level,
          ai_summary = EXCLUDED.ai_summary,
          ai_insights = EXCLUDED.ai_insights,
          processed_at = CURRENT_TIMESTAMP
      `, [
        anonymizedEmailId,
        analytics.sentiment_score,
        analytics.topic_category,
        analytics.urgency_level,
        analytics.entity_count,
        analytics.word_count,
        analytics.ai_summary,
        JSON.stringify(analytics.ai_insights)
      ]);

      return true;
    } catch (error) {
      console.error(chalk.red('❌ Failed to store email analytics:'), error.message);
      return false;
    }
  }
}
