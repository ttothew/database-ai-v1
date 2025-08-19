import { getPool } from '../config/database.js';
import chalk from 'chalk';

/**
 * Email Schema for privatedata_db
 * Contains original Gmail emails (no AI access)
 */
export class EmailSchema {
  constructor() {
    this.privatePool = getPool('privatedata');
  }

  /**
   * Initialize email tables in privatedata database
   */
  async initialize() {
    try {
      console.log(chalk.blue('📋 Creating email tables in privatedata database...'));
      
      // Create table if it doesn't exist (preserve existing data)
      await this.privatePool.query(`
        CREATE TABLE IF NOT EXISTS emails (
          id SERIAL PRIMARY KEY,
          message_id VARCHAR(255) UNIQUE NOT NULL,
          thread_id VARCHAR(255),
          subject TEXT,
          sender_email VARCHAR(255),
          sender_name VARCHAR(255),
          recipient_emails TEXT[],
          recipient_names TEXT[],
          cc_emails TEXT[],
          bcc_emails TEXT[],
          body TEXT,
          snippet TEXT,
          labels TEXT[],
          received_date TIMESTAMP,
          internal_date VARCHAR(50),
          is_read BOOLEAN DEFAULT false,
          is_important BOOLEAN DEFAULT false,
          has_attachments BOOLEAN DEFAULT false,
          is_replied_to BOOLEAN DEFAULT false,
          email_type VARCHAR(20) DEFAULT 'received',
          size_estimate INTEGER,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Add email_type column if it doesn't exist
      try {
        await this.privatePool.query(`
          ALTER TABLE emails 
          ADD COLUMN IF NOT EXISTS email_type VARCHAR(20) DEFAULT 'received'
        `);
        console.log(chalk.green('✅ Email type column migration completed'));
      } catch (error) {
        console.log(chalk.yellow('ℹ️  Column email_type already exists or migration not needed'));
      }

      // Update existing emails without email_type (run regardless of column creation)
      try {
        const updateResult = await this.privatePool.query(`
          UPDATE emails 
          SET email_type = CASE 
            WHEN 'SENT' = ANY(labels) THEN 'sent'
            ELSE 'received'
          END
          WHERE email_type IS NULL
        `);

        if (updateResult.rowCount > 0) {
          console.log(chalk.green(`✅ Updated ${updateResult.rowCount} existing emails with correct email_type`));
        } else {
          console.log(chalk.blue('ℹ️  No emails needed email_type updates'));
        }
      } catch (updateError) {
        console.error(chalk.red('❌ Failed to update existing emails:'), updateError.message);
      }

      // Verify the schema was created correctly
      const schemaCheck = await this.privatePool.query(`
        SELECT column_name, data_type, udt_name 
        FROM information_schema.columns 
        WHERE table_name = 'emails' AND table_schema = 'public'
        AND column_name IN ('recipient_emails', 'recipient_names', 'cc_emails', 'bcc_emails', 'labels')
        ORDER BY column_name
      `);
      
      console.log(chalk.cyan('🔍 Verified table schema for array columns:'));
      schemaCheck.rows.forEach(row => {
        console.log(chalk.cyan(`  ${row.column_name}: ${row.data_type} (${row.udt_name})`));
      });

      console.log(chalk.green('✅ Email tables created successfully in privatedata database'));
      return true;
    } catch (error) {
      console.error(chalk.red('❌ Failed to create email tables:'), error);
      throw error;
    }
  }

  /**
   * Store email in privatedata database
   */
  async storeEmail(emailData) {
    try {
      // Debug: Check actual table schema to verify column types
      const schemaCheck = await this.privatePool.query(`
        SELECT column_name, data_type, udt_name 
        FROM information_schema.columns 
        WHERE table_name = 'emails' AND table_schema = 'public'
        AND column_name IN ('recipient_emails', 'recipient_names', 'cc_emails', 'bcc_emails', 'labels')
        ORDER BY column_name
      `);
      
      console.log(chalk.cyan('🔍 Debug - Table schema for array columns:'));
      schemaCheck.rows.forEach(row => {
        console.log(chalk.cyan(`  ${row.column_name}: ${row.data_type} (${row.udt_name})`));
      });

      // Debug: Log the data being inserted to identify JSON issues
      console.log(chalk.cyan('🔍 Debug - Email data types:'));
      console.log(chalk.cyan(`  recipient_emails: ${typeof emailData.recipient_emails} - ${Array.isArray(emailData.recipient_emails)} - ${JSON.stringify(emailData.recipient_emails)}`));
      console.log(chalk.cyan(`  recipient_names: ${typeof emailData.recipient_names} - ${Array.isArray(emailData.recipient_names)} - ${JSON.stringify(emailData.recipient_names)}`));
      console.log(chalk.cyan(`  cc_emails: ${typeof emailData.cc_emails} - ${Array.isArray(emailData.cc_emails)} - ${JSON.stringify(emailData.cc_emails)}`));
      console.log(chalk.cyan(`  bcc_emails: ${typeof emailData.bcc_emails} - ${Array.isArray(emailData.bcc_emails)} - ${JSON.stringify(emailData.bcc_emails)}`));
      console.log(chalk.cyan(`  labels: ${typeof emailData.labels} - ${Array.isArray(emailData.labels)} - ${JSON.stringify(emailData.labels)}`));

      const result = await this.privatePool.query(`
        INSERT INTO emails (
          message_id, thread_id, subject, sender_email, sender_name,
          recipient_emails, recipient_names, cc_emails, bcc_emails,
          body, snippet, labels, received_date, internal_date,
          is_read, is_important, has_attachments, is_replied_to, email_type, size_estimate
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
        ON CONFLICT (message_id) 
        DO UPDATE SET
          subject = EXCLUDED.subject,
          body = EXCLUDED.body,
          snippet = EXCLUDED.snippet,
          labels = EXCLUDED.labels,
          updated_at = CURRENT_TIMESTAMP
        RETURNING id
      `, [
        emailData.message_id,
        emailData.thread_id,
        emailData.subject,
        emailData.sender_email,
        emailData.sender_name,
        Array.isArray(emailData.recipient_emails) ? emailData.recipient_emails : [],
        Array.isArray(emailData.recipient_names) ? emailData.recipient_names : [],
        Array.isArray(emailData.cc_emails) ? emailData.cc_emails : [],
        Array.isArray(emailData.bcc_emails) ? emailData.bcc_emails : [],
        emailData.body,
        emailData.snippet,
        Array.isArray(emailData.labels) ? emailData.labels : [],
        emailData.received_date,
        emailData.internal_date,
        emailData.is_read,
        emailData.is_important,
        emailData.has_attachments,
        emailData.is_replied_to,
        emailData.email_type,
        emailData.size_estimate
      ]);

      return result.rows[0].id;
    } catch (error) {
      console.error(chalk.red('❌ Failed to store email:'), error.message);
      console.error(chalk.red('❌ Full error:'), error);
      throw error;
    }
  }

  /**
   * Search emails in privatedata database
   */
  async searchEmails(query, limit = 50) {
    try {
      const result = await this.privatePool.query(`
        SELECT 
          id, message_id, subject, sender_email, sender_name,
          snippet, received_date, labels, is_read, is_important
        FROM emails
        WHERE 
          to_tsvector('english', subject || ' ' || body || ' ' || snippet) 
          @@ plainto_tsquery('english', $1)
        ORDER BY received_date DESC
        LIMIT $2
      `, [query, limit]);

      return result.rows;
    } catch (error) {
      console.error(chalk.red('❌ Failed to search emails:'), error.message);
      return [];
    }
  }

  /**
   * Get email by ID
   */
  async getEmail(id) {
    try {
      const result = await this.privatePool.query(`
        SELECT * FROM emails WHERE id = $1
      `, [id]);

      return result.rows[0] || null;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get email:'), error.message);
      return null;
    }
  }

  /**
   * Get email by message ID
   */
  async getEmailByMessageId(messageId) {
    try {
      const result = await this.privatePool.query(`
        SELECT * FROM emails WHERE message_id = $1
      `, [messageId]);

      return result.rows[0] || null;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get email by message ID:'), error.message);
      return null;
    }
  }

  /**
   * Get recent emails
   */
  async getRecentEmails(limit = 20) {
    try {
      const result = await this.privatePool.query(`
        SELECT 
          id, message_id, subject, sender_email, sender_name,
          snippet, received_date, labels, is_read, is_important
        FROM emails
        ORDER BY received_date DESC
        LIMIT $1
      `, [limit]);

      return result.rows;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get recent emails:'), error.message);
      return [];
    }
  }

  /**
   * Get email count
   */
  async getEmailCount() {
    try {
      const result = await this.privatePool.query('SELECT COUNT(*) FROM emails');
      return parseInt(result.rows[0].count);
    } catch (error) {
      console.error(chalk.red('❌ Failed to get email count:'), error.message);
      return 0;
    }
  }
}
