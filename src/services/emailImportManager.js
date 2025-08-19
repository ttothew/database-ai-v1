import GmailService from './gmailService.js';
import { EmailSchema } from '../database/emailSchema.js';
import { AnonymizationService } from './anonymizationService.js';
import { AnonymizedEmailSchema } from '../database/anonymizedEmailSchema.js';
import { getPool } from '../config/database.js';
import chalk from 'chalk';
import ora from 'ora';

/**
 * Email Import Manager with integrated anonymization
 * Imports emails to privatedata and creates anonymized versions for knowledge_db
 */
export class EmailImportManager {
  constructor() {
    this.gmailService = new GmailService();
    this.emailSchema = new EmailSchema();
    this.anonymizationService = new AnonymizationService();
    this.anonymizedEmailSchema = new AnonymizedEmailSchema();
    this.isInitialized = false;
  }

  /**
   * Initialize all services and database schemas
   */
  async initialize() {
    if (this.isInitialized) {
      return true;
    }

    try {
      console.log(chalk.blue('🚀 Initializing Email Import Manager with anonymization...'));
      
      // Initialize Gmail service
      const gmailInitialized = await this.gmailService.initialize();
      if (!gmailInitialized) {
        console.log(chalk.red('❌ Failed to initialize Gmail service'));
        return false;
      }

      // Initialize email schema (privatedata)
      const emailSchemaInitialized = await this.emailSchema.initialize();
      if (!emailSchemaInitialized) {
        console.log(chalk.red('❌ Failed to initialize email schema'));
        return false;
      }

      // Initialize anonymization service (privatedata mappings)
      const anonymizationInitialized = await this.anonymizationService.initialize();
      if (!anonymizationInitialized) {
        console.log(chalk.red('❌ Failed to initialize anonymization service'));
        return false;
      }

      // Initialize anonymized email schema (knowledge_db)
      const anonymizedSchemaInitialized = await this.anonymizedEmailSchema.initialize();
      if (!anonymizedSchemaInitialized) {
        console.log(chalk.red('❌ Failed to initialize anonymized email schema'));
        return false;
      }

      console.log(chalk.green('✅ Email Import Manager initialized successfully'));
      console.log(chalk.blue('📧 Gmail data will be stored in privatedata database (no AI access)'));
      console.log(chalk.yellow('🔒 Anonymized data will be stored in knowledge database (AI accessible)'));
      
      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error(chalk.red('❌ Failed to initialize Email Import Manager:'), error.message);
      return false;
    }
  }

  /**
   * Import emails with integrated anonymization pipeline
   * @param {number} count - Number of emails to import (default: 100)
   * @param {string} query - Gmail search query (optional)
   * @param {boolean} skipExisting - Skip emails that already exist (default: true)
   */
  async importEmails(count = 100, query = '', skipExisting = true) {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    const spinner = ora(`Importing ${count} emails from Gmail...`).start();
    
    try {
      // If skipExisting is true, modify the query to exclude already imported emails
      let finalQuery = query;
      if (skipExisting) {
        // Get the most recent email date from our database
        const latestEmail = await this.emailSchema.getRecentEmails(1);
        if (latestEmail.length > 0) {
          const latestDate = new Date(latestEmail[0].received_date);
          const dateStr = latestDate.toISOString().split('T')[0]; // YYYY-MM-DD format
          
          // Add date filter to Gmail query to get emails newer than our latest
          finalQuery = query ? `${query} after:${dateStr}` : `after:${dateStr}`;
          spinner.text = `Fetching emails newer than ${dateStr}...`;
          console.log(chalk.blue(`🔍 Searching for emails newer than ${dateStr}`));
        }
      }

      // Fetch emails from Gmail
      const emails = await this.gmailService.fetchEmails(count, finalQuery);
      
      if (emails.length === 0) {
        spinner.stop();
        console.log(chalk.yellow('📭 No new emails found to import'));
        return { success: true, imported: 0, skipped: 0, anonymized: 0 };
      }

      spinner.text = `Processing ${emails.length} emails with anonymization...`;

      let imported = 0;
      let skipped = 0;
      let anonymized = 0;

      for (const email of emails) {
        try {
          // Check if email already exists in privatedata
          const existingEmail = await this.emailSchema.getEmailByMessageId(email.id);

          let emailStored = false;
          if (!existingEmail) {
            // Convert Gmail API format to our schema format
            const emailData = {
              message_id: email.id,
              thread_id: email.threadId,
              subject: email.subject,
              sender_email: this.extractEmail(email.from),
              sender_name: this.extractName(email.from),
              recipient_emails: this.parseEmailList(email.to),
              recipient_names: this.parseNameList(email.to),
              cc_emails: this.parseEmailList(email.cc),
              bcc_emails: this.parseEmailList(email.bcc),
              body: email.body,
              snippet: email.snippet,
              labels: Array.isArray(email.labels) ? email.labels : [],
              received_date: new Date(email.date),
              internal_date: email.internalDate,
              is_read: !email.labels.includes('UNREAD'),
              is_important: email.labels.includes('IMPORTANT'),
              has_attachments: email.labels.includes('HAS_ATTACHMENTS'),
              size_estimate: email.sizeEstimate
            };

            // Store original email in privatedata
            await this.emailSchema.storeEmail(emailData);
            imported++;
            emailStored = true;
            console.log(chalk.green(`📥 Stored: ${email.subject || 'No Subject'}`));
          } else {
            skipped++;
            console.log(chalk.yellow(`⏭️  Skipped: ${email.subject || 'No Subject'} (duplicate)`));
          }

          // Always try to create anonymized version (even for existing emails)
          try {
            // Convert Gmail API format to our schema format for anonymization
            const emailForAnonymization = {
              message_id: email.id,
              thread_id: email.threadId,
              subject: email.subject,
              sender_email: this.extractEmail(email.from),
              sender_name: this.extractName(email.from),
              recipient_emails: this.parseEmailList(email.to),
              recipient_names: this.parseNameList(email.to),
              cc_emails: this.parseEmailList(email.cc),
              bcc_emails: this.parseEmailList(email.bcc),
              body: email.body,
              snippet: email.snippet,
              labels: email.labels,
              received_date: new Date(email.date),
              internal_date: email.internalDate,
              is_read: !email.labels.includes('UNREAD'),
              is_important: email.labels.includes('IMPORTANT'),
              has_attachments: email.labels.includes('HAS_ATTACHMENTS'),
              email_type: 'received', // Mark as received email
              size_estimate: email.sizeEstimate
            };

            const anonymizationResult = await this.anonymizeAndStoreEmail(emailForAnonymization);
            if (anonymizationResult.success) {
              anonymized++;
              console.log(chalk.blue(`🔒 Anonymized: ${email.subject || 'No Subject'} (${anonymizationResult.entitiesFound} entities)`));
            }
          } catch (anonymizationError) {
            console.error(chalk.yellow(`⚠️  Anonymization failed for: ${email.subject || 'No Subject'}`), anonymizationError.message);
          }

        } catch (error) {
          console.error(chalk.red(`❌ Failed to process email: ${email.subject || 'No Subject'}`), error.message);
        }
      }

      spinner.stop();
      
      console.log(chalk.green('\n✅ Email import completed!'));
      console.log(chalk.blue(`📊 Results: ${imported} imported, ${skipped} skipped, ${anonymized} anonymized`));
      
      return { 
        success: true, 
        imported, 
        skipped, 
        anonymized,
        total: emails.length
      };

    } catch (error) {
      spinner.stop();
      console.error(chalk.red('❌ Email import failed:'), error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Helper method to extract email address from "Name <email>" format
   */
  extractEmail(emailString) {
    if (!emailString) return '';
    const match = emailString.match(/<(.+?)>/);
    return match ? match[1] : emailString;
  }

  /**
   * Helper method to extract name from "Name <email>" format
   */
  extractName(emailString) {
    if (!emailString) return '';
    const match = emailString.match(/^(.+?)\s*</);
    return match ? match[1].trim() : '';
  }

  /**
   * Helper method to parse comma-separated email list
   */
  parseEmailList(emailString) {
    if (!emailString) return [];
    return emailString.split(',').map(email => this.extractEmail(email.trim())).filter(email => email);
  }

  /**
   * Helper method to parse comma-separated name list
   */
  parseNameList(emailString) {
    if (!emailString) return [];
    return emailString.split(',').map(email => this.extractName(email.trim())).filter(name => name);
  }

  /**
   * Anonymize email content and store in knowledge_db
   * @param {Object} email - Original email object
   * @returns {Object} - Anonymization result
   */
  async anonymizeAndStoreEmail(email) {
    try {
      // Prepare text content for anonymization
      const textToAnonymize = [
        email.subject || '',
        email.body || '',
        email.snippet || '',
        email.sender_name || email.sender_email || '',
        ...(email.recipient_names || email.recipient_emails || [])
      ].join(' ');

      // Anonymize the content
      const anonymizationResult = await this.anonymizationService.anonymizeText(
        textToAnonymize, 
        'gmail-user' // User ID for mapping isolation
      );

      if (!anonymizationResult.success) {
        throw new Error(anonymizationResult.error);
      }

      // Extract anonymized parts
      const anonymizedData = {
        subject: await this.anonymizationService.anonymizeText(email.subject || '', 'gmail-user'),
        body: await this.anonymizationService.anonymizeText(email.body || '', 'gmail-user'),
        snippet: await this.anonymizationService.anonymizeText(email.snippet || '', 'gmail-user'),
        sender: await this.anonymizationService.anonymizeText(email.sender_name || email.sender_email || '', 'gmail-user'),
        sender_email: await this.anonymizationService.anonymizeEmailAddress(email.sender_email || '', 'gmail-user'),
        recipients: await Promise.all(
          (email.recipient_names || email.recipient_emails || []).map(recipient => 
            this.anonymizationService.anonymizeText(recipient, 'gmail-user')
          )
        ),
        recipient_emails: await this.anonymizationService.anonymizeRecipientEmails(email.recipient_emails || [], 'gmail-user')
      };

      // Store anonymized email in knowledge_db
      const anonymizedEmailId = await this.anonymizedEmailSchema.storeAnonymizedEmail(email, {
        subject: anonymizedData.subject.anonymizedText,
        body: anonymizedData.body.anonymizedText,
        snippet: anonymizedData.snippet.anonymizedText,
        sender: anonymizedData.sender.anonymizedText,
        sender_email: anonymizedData.sender_email,
        recipients: anonymizedData.recipients.map(r => r.anonymizedText),
        recipient_emails: anonymizedData.recipient_emails
      });

      return {
        success: true,
        anonymizedEmailId,
        entitiesFound: anonymizationResult.entities.length,
        mappings: anonymizationResult.mappings
      };
    } catch (error) {
      console.error(chalk.red('❌ Email anonymization failed:'), error.message);
      return {
        success: false,
        error: error.message,
        entitiesFound: 0
      };
    }
  }

  /**
   * Search emails in privatedata database (original content)
   * @param {string} searchTerm - Search term
   * @param {number} limit - Maximum results
   * @returns {Array} - Search results
   */
  async searchEmails(searchTerm, limit = 50) {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    try {
      return await this.emailSchema.searchEmails(searchTerm, limit);
    } catch (error) {
      console.error(chalk.red('❌ Email search failed:'), error.message);
      return [];
    }
  }

  /**
   * Search anonymized emails in knowledge database (AI-safe)
   * @param {string} searchTerm - Search term
   * @param {number} limit - Maximum results
   * @returns {Array} - Search results
   */
  async searchAnonymizedEmails(searchTerm, limit = 50) {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    try {
      return await this.anonymizedEmailSchema.searchAnonymizedEmails(searchTerm, limit);
    } catch (error) {
      console.error(chalk.red('❌ Anonymized email search failed:'), error.message);
      return [];
    }
  }

  /**
   * Get recent emails from privatedata database
   * @param {number} limit - Maximum results
   * @returns {Array} - Recent emails
   */
  async getRecentEmails(limit = 20) {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    try {
      return await this.emailSchema.getRecentEmails(limit);
    } catch (error) {
      console.error(chalk.red('❌ Failed to get recent emails:'), error.message);
      return [];
    }
  }

  /**
   * Get recent anonymized emails from knowledge database (AI-safe)
   * @param {number} limit - Maximum results
   * @returns {Array} - Recent anonymized emails
   */
  async getRecentAnonymizedEmails(limit = 20) {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    try {
      return await this.anonymizedEmailSchema.getRecentAnonymizedEmails(limit);
    } catch (error) {
      console.error(chalk.red('❌ Failed to get recent anonymized emails:'), error.message);
      return [];
    }
  }

  /**
   * Get Gmail user profile
   * @returns {Object} - User profile
   */
  async getGmailProfile() {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    try {
      return await this.gmailService.getProfile();
    } catch (error) {
      console.error(chalk.red('❌ Failed to get Gmail profile:'), error.message);
      return null;
    }
  }

  /**
   * Get anonymization statistics
   * @returns {Object} - Anonymization stats
   */
  async getAnonymizationStats() {
    if (!this.isInitialized) {
      throw new Error('Email Import Manager not initialized. Call initialize() first.');
    }

    try {
      const mappings = await this.anonymizationService.getMappings('gmail-user');
      const privatePool = getPool('privatedata');
      const knowledgePool = getPool('knowledge');

      const [originalCount, anonymizedCount] = await Promise.all([
        privatePool.query('SELECT COUNT(*) FROM emails'),
        knowledgePool.query('SELECT COUNT(*) FROM anonymized_emails')
      ]);

      return {
        totalMappings: mappings.length,
        originalEmails: parseInt(originalCount.rows[0].count),
        anonymizedEmails: parseInt(anonymizedCount.rows[0].count),
        mappingsByType: mappings.reduce((acc, mapping) => {
          acc[mapping.entity_type] = (acc[mapping.entity_type] || 0) + 1;
          return acc;
        }, {})
      };
    } catch (error) {
      console.error(chalk.red('❌ Failed to get anonymization stats:'), error.message);
      return null;
    }
  }
}
