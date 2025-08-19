import { google } from 'googleapis';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import readline from 'readline';
import chalk from 'chalk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Gmail API scopes - readonly access to Gmail
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];
const TOKEN_PATH = path.join(__dirname, '../../config/gmail-token.json');
const CREDENTIALS_PATH = path.join(__dirname, '../../config/gmail-credentials.json');

class GmailService {
  constructor() {
    this.gmail = null;
    this.auth = null;
  }

  /**
   * Initialize Gmail service with OAuth2 authentication
   */
  async initialize() {
    try {
      console.log(chalk.blue('🔐 Initializing Gmail API with OAuth2...'));
      
      // Load client secrets from credentials file
      const credentials = await this.loadCredentials();
      const { client_secret, client_id, redirect_uris } = credentials.installed;
      
      // Create OAuth2 client
      this.auth = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
      
      // Check if we have previously stored a token
      try {
        const token = await fs.readFile(TOKEN_PATH);
        this.auth.setCredentials(JSON.parse(token));
        console.log(chalk.green('✅ Using existing Gmail authentication token'));
      } catch (error) {
        // No token found, need to get new one
        await this.getNewToken();
      }
      
      // Initialize Gmail API
      this.gmail = google.gmail({ version: 'v1', auth: this.auth });
      
      console.log(chalk.green('✅ Gmail API initialized successfully'));
      return true;
    } catch (error) {
      console.error(chalk.red('❌ Failed to initialize Gmail API:'), error.message);
      return false;
    }
  }

  /**
   * Load OAuth2 credentials from file
   */
  async loadCredentials() {
    try {
      const content = await fs.readFile(CREDENTIALS_PATH);
      return JSON.parse(content);
    } catch (error) {
      throw new Error(`Credentials file not found at ${CREDENTIALS_PATH}. Please download it from Google Cloud Console.`);
    }
  }

  /**
   * Get new OAuth2 token through user consent
   */
  async getNewToken() {
    const authUrl = this.auth.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
    });

    console.log(chalk.yellow('\n🌐 Authorize this app by visiting this url:'));
    console.log(chalk.cyan(authUrl));
    console.log(chalk.yellow('\nAfter authorization, you will be redirected to a localhost URL.'));
    console.log(chalk.yellow('Copy the "code" parameter from that URL and paste it below.\n'));
    
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    return new Promise((resolve, reject) => {
      rl.question(chalk.yellow('📝 Enter the authorization code here: '), async (code) => {
        rl.close();
        try {
          // Clean the code (remove any whitespace)
          const cleanCode = code.trim();
          
          console.log(chalk.blue('🔄 Exchanging authorization code for tokens...'));
          const { tokens } = await this.auth.getToken(cleanCode);
          this.auth.setCredentials(tokens);
          
          // Store the token to disk for later program executions
          await fs.writeFile(TOKEN_PATH, JSON.stringify(tokens));
          console.log(chalk.green('✅ OAuth2 tokens stored successfully'));
          resolve();
        } catch (error) {
          console.error(chalk.red('❌ Error retrieving access token:'), error.message);
          console.error(chalk.yellow('💡 Make sure you copied the full authorization code from the URL'));
          reject(error);
        }
      });
    });
  }

  /**
   * Fetch emails from Gmail
   * @param {number} maxResults - Maximum number of emails to fetch (default: 100)
   * @param {string} query - Gmail search query (optional)
   */
  async fetchEmails(maxResults = 100, query = '') {
    if (!this.gmail) {
      throw new Error('Gmail service not initialized. Call initialize() first.');
    }

    try {
      console.log(chalk.blue(`📧 Fetching ${maxResults} emails from Gmail...`));
      
      // Get list of message IDs
      const listResponse = await this.gmail.users.messages.list({
        userId: 'me',
        maxResults: maxResults,
        q: query
      });

      if (!listResponse.data.messages || listResponse.data.messages.length === 0) {
        console.log(chalk.yellow('📭 No emails found'));
        return [];
      }

      const messageIds = listResponse.data.messages.map(msg => msg.id);
      console.log(chalk.blue(`📨 Found ${messageIds.length} emails, fetching details...`));

      // Batch get email details for efficiency
      const emails = [];
      const batchSize = 100; // Gmail API supports up to 100 in batch
      
      for (let i = 0; i < messageIds.length; i += batchSize) {
        const batch = messageIds.slice(i, i + batchSize);
        const batchEmails = await this.fetchEmailBatch(batch);
        emails.push(...batchEmails);
      }

      console.log(chalk.green(`✅ Successfully fetched ${emails.length} emails`));
      return emails;
    } catch (error) {
      console.error(chalk.red('❌ Error fetching emails:'), error.message);
      throw error;
    }
  }

  /**
   * Fetch a batch of emails by their IDs
   * @param {string[]} messageIds - Array of Gmail message IDs
   */
  async fetchEmailBatch(messageIds) {
    const emails = [];
    
    for (const messageId of messageIds) {
      try {
        const response = await this.gmail.users.messages.get({
          userId: 'me',
          id: messageId,
          format: 'full'
        });

        const email = this.parseEmailData(response.data);
        emails.push(email);
      } catch (error) {
        console.warn(chalk.yellow(`⚠️  Failed to fetch email ${messageId}:`, error.message));
      }
    }

    return emails;
  }

  /**
   * Parse Gmail API response into structured email data
   * @param {object} messageData - Gmail API message data
   */
  parseEmailData(messageData) {
    const headers = messageData.payload.headers;
    const getHeader = (name) => headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

    // Extract email body
    let body = '';
    if (messageData.payload.body.data) {
      body = Buffer.from(messageData.payload.body.data, 'base64').toString();
    } else if (messageData.payload.parts) {
      // Multi-part email, find text/plain part
      const textPart = messageData.payload.parts.find(part => 
        part.mimeType === 'text/plain' && part.body.data
      );
      if (textPart) {
        body = Buffer.from(textPart.body.data, 'base64').toString();
      }
    }

    return {
      id: messageData.id,
      threadId: messageData.threadId,
      subject: getHeader('Subject'),
      from: getHeader('From'),
      to: getHeader('To'),
      cc: getHeader('Cc'),
      bcc: getHeader('Bcc'),
      date: getHeader('Date'),
      body: body.substring(0, 5000), // Limit body length
      snippet: messageData.snippet,
      labels: messageData.labelIds || [],
      internalDate: new Date(parseInt(messageData.internalDate)),
      sizeEstimate: messageData.sizeEstimate
    };
  }

  /**
   * Get Gmail account profile information
   */
  async getProfile() {
    if (!this.gmail) {
      throw new Error('Gmail service not initialized. Call initialize() first.');
    }

    try {
      const response = await this.gmail.users.getProfile({ userId: 'me' });
      return {
        emailAddress: response.data.emailAddress,
        messagesTotal: response.data.messagesTotal,
        threadsTotal: response.data.threadsTotal,
        historyId: response.data.historyId
      };
    } catch (error) {
      console.error(chalk.red('❌ Error getting Gmail profile:'), error.message);
      throw error;
    }
  }
}

export default GmailService;
