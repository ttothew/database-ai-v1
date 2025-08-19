import GmailService from './gmailService.js';
import { EmailSchema } from '../database/emailSchema.js';
import { AnonymizedEmailSchema } from '../database/anonymizedEmailSchema.js';
import chalk from 'chalk';

/**
 * Reply Detection Service
 * Downloads sent emails and uses thread IDs to detect replies
 */
export class ReplyDetectionService {
  constructor() {
    this.gmailService = new GmailService();
    this.emailSchema = new EmailSchema();
    this.anonymizedEmailSchema = new AnonymizedEmailSchema();
    this.sentThreadIds = new Set();
  }

  /**
   * Download all sent emails and extract thread IDs
   */
  async downloadSentEmails() {
    try {
      console.log(chalk.blue('📤 Downloading sent emails to detect replies...'));
      
      let pageToken = null;
      let totalSent = 0;
      
      do {
        // Get batch of sent email IDs
        const listResponse = await this.gmailService.gmail.users.messages.list({
          userId: 'me',
          q: 'in:sent',
          maxResults: 500,
          pageToken
        });

        if (!listResponse.data.messages) {
          break;
        }

        console.log(chalk.cyan(`📥 Processing ${listResponse.data.messages.length} sent emails...`));

        // Download sent emails in batches to avoid rate limits
        const batchSize = 50;
        for (let i = 0; i < listResponse.data.messages.length; i += batchSize) {
          const batch = listResponse.data.messages.slice(i, i + batchSize);
          
          const emailPromises = batch.map(async (msg) => {
            try {
              const email = await this.gmailService.gmail.users.messages.get({
                userId: 'me',
                id: msg.id,
                format: 'full'
              });
              
              // Parse email data
              const parsedEmail = this.gmailService.parseEmailData(email.data);
              
              // Store sent email in database with email_type='sent'
              const emailData = {
                message_id: parsedEmail.id,
                thread_id: parsedEmail.threadId,
                subject: parsedEmail.subject,
                sender_email: this.extractEmail(parsedEmail.from),
                sender_name: this.extractName(parsedEmail.from),
                recipient_emails: this.parseEmailList(parsedEmail.to),
                recipient_names: this.parseNameList(parsedEmail.to),
                cc_emails: this.parseEmailList(parsedEmail.cc),
                bcc_emails: this.parseEmailList(parsedEmail.bcc),
                body: parsedEmail.body,
                snippet: parsedEmail.snippet,
                labels: Array.isArray(parsedEmail.labels) ? parsedEmail.labels : [],
                received_date: parsedEmail.internalDate,
                internal_date: parsedEmail.internalDate.toISOString(),
                is_read: true, // Sent emails are always "read"
                is_important: parsedEmail.labels.includes('IMPORTANT'),
                has_attachments: parsedEmail.labels.includes('HAS_ATTACHMENTS'),
                is_replied_to: false,
                email_type: 'sent', // Mark as sent email
                size_estimate: parsedEmail.sizeEstimate
              };

              // Store in database
              await this.emailSchema.storeEmail(emailData);
              
              // Extract thread ID for reply detection
              if (email.data.threadId) {
                this.sentThreadIds.add(email.data.threadId);
              }
              
              return email.data.threadId;
            } catch (error) {
              console.error(chalk.yellow(`⚠️ Failed to get sent email ${msg.id}:`, error.message));
              return null;
            }
          });

          await Promise.all(emailPromises);
          totalSent += batch.length;
          
          // Rate limiting - pause between batches
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        pageToken = listResponse.data.nextPageToken;
        console.log(chalk.green(`✅ Processed ${totalSent} sent emails so far...`));
        
      } while (pageToken);

      console.log(chalk.green(`🎯 Found ${this.sentThreadIds.size} unique thread IDs from ${totalSent} sent emails`));
      console.log(chalk.green(`💾 Stored ${totalSent} sent emails in database`));
      return this.sentThreadIds;
      
    } catch (error) {
      console.error(chalk.red('❌ Failed to download sent emails:'), error.message);
      throw error;
    }
  }

  /**
   * Mark inbox emails as replied to based on sent thread IDs
   */
  async markRepliedEmails() {
    try {
      if (this.sentThreadIds.size === 0) {
        console.log(chalk.yellow('⚠️ No sent thread IDs available. Run downloadSentEmails() first.'));
        return 0;
      }

      console.log(chalk.blue('🔍 Marking inbox emails as replied to...'));

      // Convert Set to Array for SQL query
      const threadIdArray = Array.from(this.sentThreadIds);
      
      // DEBUG: Check what emails exist and their email_type values
      console.log(chalk.magenta('🔍 DEBUG: Checking existing emails...'));
      const allEmails = await this.emailSchema.privatePool.query(`
        SELECT message_id, thread_id, subject, email_type, is_replied_to, labels
        FROM emails 
        ORDER BY received_date DESC 
        LIMIT 10
      `);
      
      console.log(chalk.magenta(`📧 Found ${allEmails.rows.length} emails in database:`));
      allEmails.rows.forEach(email => {
        console.log(chalk.magenta(`  • ${email.subject} | Thread: ${email.thread_id} | Type: ${email.email_type} | Replied: ${email.is_replied_to}`));
      });
      
      // DEBUG: Check for thread ID matches
      console.log(chalk.magenta(`🔍 DEBUG: Looking for thread ID matches...`));
      console.log(chalk.magenta(`Sent thread IDs: ${Array.from(this.sentThreadIds).slice(0, 3).join(', ')}...`));
      
      const matchingEmails = await this.emailSchema.privatePool.query(`
        SELECT message_id, thread_id, subject, email_type, is_replied_to
        FROM emails 
        WHERE thread_id = ANY($1::text[])
        ORDER BY received_date DESC
      `, [threadIdArray]);
      
      console.log(chalk.magenta(`📧 Found ${matchingEmails.rows.length} emails with matching thread IDs:`));
      matchingEmails.rows.forEach(email => {
        console.log(chalk.magenta(`  • ${email.subject} | Thread: ${email.thread_id} | Type: ${email.email_type} | Replied: ${email.is_replied_to}`));
      });
      
      // Update emails that have thread IDs matching sent emails
      const result = await this.emailSchema.privatePool.query(`
        UPDATE emails 
        SET is_replied_to = true, updated_at = CURRENT_TIMESTAMP
        WHERE thread_id = ANY($1::text[]) 
          AND (is_replied_to = false OR is_replied_to IS NULL)
          AND email_type = 'received'
        RETURNING message_id, subject
      `, [threadIdArray]);

      console.log(chalk.green(`✅ Marked ${result.rows.length} emails as replied to`));
      
      // Log some examples
      if (result.rows.length > 0) {
        console.log(chalk.cyan('📧 Examples of emails marked as replied:'));
        result.rows.slice(0, 3).forEach(email => {
          console.log(chalk.cyan(`  • ${email.subject}`));
        });
      }

      return result.rows.length;
      
    } catch (error) {
      console.error(chalk.red('❌ Failed to mark replied emails:'), error.message);
      throw error;
    }
  }

  /**
   * Update anonymized emails with reply status
   */
  async updateAnonymizedReplyStatus() {
    try {
      console.log(chalk.blue('🔄 Updating anonymized emails with reply status...'));

      // Get replied email IDs from private database
      const repliedEmails = await this.emailSchema.privatePool.query(`
        SELECT message_id FROM emails WHERE is_replied_to = true
      `);

      if (repliedEmails.rows.length === 0) {
        console.log(chalk.yellow('📧 No replied emails found to update'));
        return 0;
      }

      const repliedIds = repliedEmails.rows.map(row => row.message_id);

      // Update anonymized emails in knowledge database
      const result = await this.anonymizedEmailSchema.knowledgePool.query(`
        UPDATE anonymized_emails 
        SET is_replied_to = true, updated_at = CURRENT_TIMESTAMP
        WHERE original_email_id = ANY($1)
        AND is_replied_to = false
        RETURNING id
      `, [repliedIds]);

      console.log(chalk.green(`✅ Updated ${result.rows.length} anonymized emails with reply status`));
      return result.rows.length;
      
    } catch (error) {
      console.error(chalk.red('❌ Failed to update anonymized reply status:'), error.message);
      throw error;
    }
  }

  /**
   * Full reply detection workflow
   */
  async detectReplies() {
    try {
      console.log(chalk.blue('🚀 Starting full reply detection workflow...'));
      
      // Initialize Gmail service first
      await this.gmailService.initialize();
      
      // Initialize email schema (includes migration for email_type column)
      await this.emailSchema.initialize();
      
      // Initialize anonymized email schema
      await this.anonymizedEmailSchema.initialize();
      
      // Step 1: Download all sent emails and extract thread IDs
      await this.downloadSentEmails();
      
      // Step 2: Mark inbox emails as replied to
      const markedCount = await this.markRepliedEmails();
      
      // Step 3: Update anonymized emails
      const updatedCount = await this.updateAnonymizedReplyStatus();
      
      console.log(chalk.green('🎉 Reply detection completed successfully!'));
      console.log(chalk.green(`📊 Summary: ${markedCount} emails marked as replied, ${updatedCount} anonymized emails updated`));
      
      return {
        sentThreadIds: this.sentThreadIds.size,
        markedEmails: markedCount,
        updatedAnonymized: updatedCount
      };
      
    } catch (error) {
      console.error(chalk.red('❌ Reply detection failed:'), error.message);
      throw error;
    }
  }

  /**
   * Get reply statistics
   */
  async getReplyStats() {
    try {
      const stats = await this.emailSchema.privatePool.query(`
        SELECT 
          COUNT(*) as total_emails,
          COUNT(*) FILTER (WHERE email_type = 'received') as received_emails,
          COUNT(*) FILTER (WHERE email_type = 'sent') as sent_emails,
          COUNT(*) FILTER (WHERE is_replied_to = true AND email_type = 'received') as replied_emails,
          COUNT(*) FILTER (WHERE is_replied_to = false AND email_type = 'received') as unreplied_emails,
          ROUND(
            COUNT(*) FILTER (WHERE is_replied_to = true AND email_type = 'received') * 100.0 / 
            NULLIF(COUNT(*) FILTER (WHERE email_type = 'received'), 0), 2
          ) as reply_percentage
        FROM emails
      `);

      return stats.rows[0];
    } catch (error) {
      console.error(chalk.red('❌ Failed to get reply stats:'), error.message);
      return null;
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

}
