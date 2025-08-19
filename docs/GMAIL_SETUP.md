# Gmail API Integration Setup Guide

This guide walks you through setting up Gmail API integration with OAuth2 authentication for your LangChain PostgreSQL AI Assistant.

**🔒 IMPORTANT SECURITY NOTE**: Gmail data is stored in the `privatedata` database and is **completely isolated from AI access**. LangChain agents and Claude AI cannot access your email data.

## Prerequisites

- Node.js application with PostgreSQL databases
- Google Cloud Console account
- Gmail account for testing

## Step 1: Google Cloud Console Setup

### 1.1 Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Note your Project ID for reference

### 1.2 Enable Gmail API

1. Navigate to **APIs & Services** > **Library**
2. Search for "Gmail API"
3. Click on Gmail API and press **Enable**

### 1.3 Create OAuth2 Credentials

1. Go to **APIs & Services** > **Credentials**
2. Click **+ CREATE CREDENTIALS** > **OAuth client ID**
3. If prompted, configure the OAuth consent screen:
   - Choose **External** user type
   - Fill in required fields (App name, User support email, Developer contact)
   - Add your email to Test users (for development)
4. For Application type, select **Desktop application**
5. Name your OAuth client (e.g., "LangChain Gmail Integration")
6. Click **Create**

### 1.4 Download Credentials

1. Click the download button next to your newly created OAuth client
2. Save the JSON file as `config/gmail-credentials.json` in your project root
3. **Important**: Add this file to your `.gitignore` to keep credentials secure

## Step 2: Project Configuration

### 2.1 Install Dependencies

The `googleapis` package should already be installed. If not:

```bash
npm install googleapis
```

### 2.2 Directory Structure

Ensure your project has this structure:

```
your-project/
├── config/
│   ├── gmail-credentials.json  # Downloaded from Google Cloud Console
│   └── gmail-token.json        # Auto-generated after first OAuth flow
├── src/
│   ├── services/
│   │   ├── gmailService.js
│   │   └── emailImportManager.js
│   └── database/
│       └── emailSchema.js
└── docs/
    └── GMAIL_SETUP.md
```

### 2.3 Environment Variables

No additional environment variables are needed. The Gmail service uses:
- `config/gmail-credentials.json` for OAuth2 client credentials
- `config/gmail-token.json` for storing access/refresh tokens

## Step 3: First-Time Authentication

### 3.1 Run the Application

```bash
npm start
```

### 3.2 Initialize Gmail Import

In the CLI, run:

```bash
/gmail-import
```

### 3.3 Complete OAuth Flow

1. The application will display a URL in the terminal
2. Copy and paste the URL into your browser
3. Sign in with your Gmail account
4. Grant the requested permissions:
   - Read your email messages and settings
   - View your email messages and settings
5. Copy the authorization code from the browser
6. Paste it back into the terminal when prompted

### 3.4 Verify Setup

The system will automatically:
- Save your tokens to `config/gmail-token.json`
- Create email database tables in the **privatedata database**
- Begin importing emails
- **🔒 Confirm that emails are stored with NO AI ACCESS**

## Step 4: Available CLI Commands

### Gmail Integration Commands

| Command | Description | Example |
|---------|-------------|---------|
| `/gmail-import [count]` | Import emails from Gmail (default: 100) | `/gmail-import 50` |
| `/gmail-search <query>` | Import emails matching search query | `/gmail-search "from:boss@company.com"` |
| `/gmail-profile` | Show Gmail account information | `/gmail-profile` |
| `/email-search <term>` | Search imported emails in database | `/email-search "meeting"` |
| `/recent-emails [count]` | Show recent imported emails | `/recent-emails 10` |

**🔒 All email commands operate on the `privatedata` database only - no AI access.**

### Gmail Search Query Examples

The `/gmail-search` command supports Gmail's advanced search syntax:

```bash
/gmail-search "from:john@example.com"
/gmail-search "subject:meeting"
/gmail-search "has:attachment"
/gmail-search "after:2024/01/01"
/gmail-search "is:unread"
/gmail-search "label:important"
```

## Step 5: Database Schema

**🔒 Emails are stored in the `privatedata` database with the following tables:**

### emails table
- `gmail_id` - Unique Gmail message ID
- `thread_id` - Gmail thread ID
- `subject` - Email subject
- `sender_email` / `sender_name` - Sender information
- `recipient_email` / `recipient_name` - Recipient information
- `email_date` - Date email was sent
- `body` - Email body content
- `snippet` - Gmail-provided snippet
- `labels` - Gmail labels (JSON)

### email_analysis table
- Stores AI-generated insights about emails (if manually processed)
- Links to emails via `email_id` foreign key
- **Note**: This table exists but AI agents cannot access it

### email_categories table
- Stores email classifications (if manually processed)
- Links to emails via `email_id` foreign key
- **Note**: This table exists but AI agents cannot access it

## Step 6: Security Architecture

### 6.1 Database Isolation

**🔒 CRITICAL SECURITY FEATURE:**
- Gmail emails are stored **exclusively** in the `privatedata` database
- LangChain agents only have access to: `session`, `knowledge`, and `anonymize` databases
- **AI agents CANNOT access the `privatedata` database under any circumstances**
- This ensures complete privacy and security of your email data

### 6.2 Token Management

- Access tokens expire after 1 hour
- Refresh tokens are used automatically to get new access tokens
- Tokens are stored locally in `config/gmail-token.json`

### 6.3 Permissions

The application requests these Gmail scopes:
- `https://www.googleapis.com/auth/gmail.readonly` - Read-only access to Gmail

### 6.4 Rate Limits

Gmail API has the following quotas:
- **1 billion quota units per day**
- **250 quota units per user per second**

Typical operations:
- List messages: 5 units per request
- Get message: 5 units per request
- Batch requests: More efficient for bulk operations

## Step 7: Troubleshooting

### Common Issues

#### "Error: invalid_grant"
- Your refresh token has expired
- Delete `config/gmail-token.json` and re-authenticate

#### "Error: access_denied"
- User denied permissions during OAuth flow
- Re-run the authentication process

#### "Error: The OAuth client was not found"
- Check that `config/gmail-credentials.json` exists and is valid
- Verify the OAuth client hasn't been deleted in Google Cloud Console

#### "Error: insufficient authentication scopes"
- The stored token doesn't have required permissions
- Delete `config/gmail-token.json` and re-authenticate

### Debug Mode

To enable detailed logging, set the environment variable:

```bash
DEBUG=gmail:* npm start
```

## Step 8: Production Considerations

### 8.1 OAuth Consent Screen

For production use:
1. Complete the OAuth consent screen verification process
2. Add your domain to authorized domains
3. Submit for Google verification if needed

### 8.2 Scaling for Multiple Users

The current implementation supports single-user authentication. For multi-user:

1. Modify token storage to be user-specific
2. Implement user authentication in your application
3. Store tokens per user in your database
4. Consider using service account authentication for server-to-server scenarios

### 8.3 Monitoring

Monitor your Gmail API usage in Google Cloud Console:
- Go to **APIs & Services** > **Quotas**
- Track daily quota usage
- Set up alerts for approaching limits

## Step 9: AI Integration Limitations

**🔒 IMPORTANT**: Due to the security architecture, AI agents **cannot** directly access Gmail data:

### What AI CANNOT Do:
- ❌ Query Gmail emails directly
- ❌ Analyze email content automatically
- ❌ Access email metadata or attachments
- ❌ Perform cross-database queries involving email data

### What You CAN Do:
- ✅ Use CLI commands to search and view emails manually
- ✅ Export email data to other databases if needed for AI analysis
- ✅ Manually copy specific email content for AI processing
- ✅ Use the application for secure email storage and retrieval

### Manual AI Analysis:
If you want AI to analyze specific emails:
1. Use `/email-search` or `/recent-emails` to find relevant emails
2. Manually copy email content from the results
3. Paste the content into a regular chat with the AI
4. The AI can then analyze the manually provided content

## Step 10: Privacy Benefits

This architecture provides maximum privacy:

- **🔒 Complete Email Privacy**: Your emails are never exposed to AI systems
- **🛡️ Data Sovereignty**: You maintain full control over your email data
- **🔐 Secure Storage**: Emails stored in isolated database with no AI access
- **📊 Selective Analysis**: You choose what (if any) email content to share with AI
- **🚫 No Automatic Processing**: AI cannot automatically scan or analyze your emails

## Support

For issues specific to Gmail API integration:
1. Check the [Gmail API documentation](https://developers.google.com/gmail/api)
2. Review Google Cloud Console logs
3. Verify your OAuth2 setup

For application-specific issues:
1. Check application logs
2. Verify database connectivity
3. Ensure all dependencies are installed

**Remember**: Gmail data is stored in `privatedata` database with NO AI ACCESS for maximum security and privacy.
