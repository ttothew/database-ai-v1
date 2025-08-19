import nlp from 'compromise';
import { getPool } from '../config/database.js';
import chalk from 'chalk';

/**
 * Anonymization Service using Compromise.js for Named Entity Recognition
 * Stores anonymization mappings in privatedata_db for maximum privacy
 */
export class AnonymizationService {
  constructor() {
    this.privatePool = getPool('privatedata');
    this.isInitialized = false;
    this.entityCounters = new Map(); // In-memory counters for consistent naming
  }

  /**
   * Initialize anonymization tables in privatedata database
   */
  async initialize() {
    if (this.isInitialized) {
      return true;
    }

    try {
      console.log(chalk.blue('🔒 Creating anonymization mapping tables in privatedata database...'));
      
      // Create anonymization mappings table
      await this.privatePool.query(`
        CREATE TABLE IF NOT EXISTS anonymization_mappings (
          id SERIAL PRIMARY KEY,
          user_id VARCHAR(255) NOT NULL,
          original_text TEXT NOT NULL,
          anonymized_text TEXT NOT NULL,
          entity_type VARCHAR(100) NOT NULL,
          context VARCHAR(255),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, original_text, entity_type)
        )
      `);

      // Create anonymization rules table for configuration
      await this.privatePool.query(`
        CREATE TABLE IF NOT EXISTS anonymization_rules (
          id SERIAL PRIMARY KEY,
          entity_type VARCHAR(100) NOT NULL UNIQUE,
          replacement_pattern VARCHAR(255) NOT NULL,
          is_enabled BOOLEAN DEFAULT true,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Insert default anonymization rules
      await this.privatePool.query(`
        INSERT INTO anonymization_rules (entity_type, replacement_pattern) 
        VALUES 
          ('Person', 'Person-{counter}'),
          ('Place', 'Location-{counter}'),
          ('Organization', 'Company-{counter}'),
          ('Date', 'Date-{counter}'),
          ('Money', 'Amount-{counter}'),
          ('Email', 'email{counter}@example.com'),
          ('Phone', '555-000-{counter}'),
          ('Url', 'website{counter}.com')
        ON CONFLICT (entity_type) DO NOTHING
      `);

      // Create indexes for better performance
      await this.privatePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymization_mappings_user_original 
        ON anonymization_mappings(user_id, original_text)
      `);

      await this.privatePool.query(`
        CREATE INDEX IF NOT EXISTS idx_anonymization_mappings_user_type 
        ON anonymization_mappings(user_id, entity_type)
      `);

      console.log(chalk.green('✅ Anonymization mapping tables created successfully'));
      console.log(chalk.yellow('🔒 Mappings stored in privatedata database (no AI access)'));
      
      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error(chalk.red('❌ Failed to initialize anonymization service:'), error.message);
      return false;
    }
  }

  /**
   * Anonymize text using NER and consistent mappings
   * @param {string} text - Text to anonymize
   * @param {string} userId - User ID for mapping isolation
   * @param {string} context - Optional context for mapping
   * @returns {Object} - Anonymization result
   */
  async anonymizeText(text, userId, context = 'email') {
    if (!text || typeof text !== 'string') {
      return {
        success: true,
        anonymizedText: text || '',
        entities: [],
        mappings: []
      };
    }

    try {
      // Use Compromise.js for Named Entity Recognition
      const doc = nlp(text);
      const entities = [];

      // Extract different types of entities
      const people = doc.people().out('array');
      const places = doc.places().out('array');
      const organizations = doc.organizations().out('array');
      
      // Extract dates using the correct Compromise.js API
      const dates = doc.match('#Date').out('array');
      const money = doc.money().out('array');

      // Extract emails using regex (Compromise.js doesn't have built-in email detection)
      const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
      const emails = text.match(emailRegex) || [];

      // Extract phone numbers using regex
      const phoneRegex = /\b(?:\+?1[-.\s]?)?\(?([0-9]{3})\)?[-.\s]?([0-9]{3})[-.\s]?([0-9]{4})\b/g;
      const phones = text.match(phoneRegex) || [];

      // Extract URLs using regex
      const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
      const urls = text.match(urlRegex) || [];

      // Add people entities
      people.forEach(person => {
        entities.push({
          original: person,
          type: 'Person',
          positions: this.findTextPositions(text, person)
        });
      });

      // Add place entities
      places.forEach(place => {
        entities.push({
          original: place,
          type: 'Place',
          positions: this.findTextPositions(text, place)
        });
      });

      // Add organization entities
      organizations.forEach(org => {
        entities.push({
          original: org,
          type: 'Organization',
          positions: this.findTextPositions(text, org)
        });
      });

      // Add date entities
      dates.forEach(date => {
        entities.push({
          original: date,
          type: 'Date',
          positions: this.findTextPositions(text, date)
        });
      });

      // Add money entities
      money.forEach(amount => {
        entities.push({
          original: amount,
          type: 'Money',
          positions: this.findTextPositions(text, amount)
        });
      });

      // Add email entities
      emails.forEach(email => {
        entities.push({
          original: email,
          type: 'Email',
          positions: [{ start: text.indexOf(email), end: text.indexOf(email) + email.length }]
        });
      });

      // Add phone entities
      phones.forEach(phone => {
        entities.push({
          original: phone,
          type: 'Phone',
          positions: [{ start: text.indexOf(phone), end: text.indexOf(phone) + phone.length }]
        });
      });

      // Add URL entities
      urls.forEach(url => {
        entities.push({
          original: url,
          type: 'Url',
          positions: [{ start: text.indexOf(url), end: text.indexOf(url) + url.length }]
        });
      });

      // Remove duplicates and sort by position (reverse order for replacement)
      const uniqueEntities = this.removeDuplicateEntities(entities);
      uniqueEntities.sort((a, b) => b.positions[0].start - a.positions[0].start);

      // Get or create anonymized mappings
      const mappings = [];
      let anonymizedText = text;

      for (const entity of uniqueEntities) {
        const mapping = await this.getOrCreateMapping(entity.original, entity.type, userId, context);
        mappings.push(mapping);

        // Replace all occurrences of the original text with anonymized version
        const regex = new RegExp(this.escapeRegExp(entity.original), 'gi');
        anonymizedText = anonymizedText.replace(regex, mapping.anonymized_text);
      }

      return {
        success: true,
        anonymizedText,
        entities: uniqueEntities,
        mappings
      };
    } catch (error) {
      console.error(chalk.red('❌ Text anonymization failed:'), error.message);
      return {
        success: false,
        error: error.message,
        anonymizedText: text,
        entities: [],
        mappings: []
      };
    }
  }

  /**
   * Find all positions of a substring in text
   * @param {string} text - Source text
   * @param {string} substring - Substring to find
   * @returns {Array} - Array of position objects
   */
  findTextPositions(text, substring) {
    const positions = [];
    let index = text.toLowerCase().indexOf(substring.toLowerCase());
    
    while (index !== -1) {
      positions.push({
        start: index,
        end: index + substring.length
      });
      index = text.toLowerCase().indexOf(substring.toLowerCase(), index + 1);
    }
    
    return positions;
  }

  /**
   * Remove duplicate entities based on original text and type
   * @param {Array} entities - Array of entities
   * @returns {Array} - Deduplicated entities
   */
  removeDuplicateEntities(entities) {
    const seen = new Set();
    return entities.filter(entity => {
      const key = `${entity.original.toLowerCase()}-${entity.type}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  /**
   * Escape special regex characters
   * @param {string} string - String to escape
   * @returns {string} - Escaped string
   */
  escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Get existing mapping or create new one
   * @param {string} originalText - Original text
   * @param {string} entityType - Type of entity
   * @param {string} userId - User ID
   * @param {string} context - Context
   * @returns {Object} - Mapping object
   */
  async getOrCreateMapping(originalText, entityType, userId, context = 'email') {
    try {
      // Check if mapping already exists
      const existingMapping = await this.privatePool.query(
        'SELECT * FROM anonymization_mappings WHERE user_id = $1 AND original_text = $2 AND entity_type = $3',
        [userId, originalText, entityType]
      );

      if (existingMapping.rows.length > 0) {
        return existingMapping.rows[0];
      }

      // Get replacement pattern for entity type
      const ruleResult = await this.privatePool.query(
        'SELECT replacement_pattern FROM anonymization_rules WHERE entity_type = $1 AND is_enabled = true',
        [entityType]
      );

      let replacementPattern = `${entityType}-{counter}`;
      if (ruleResult.rows.length > 0) {
        replacementPattern = ruleResult.rows[0].replacement_pattern;
      }

      // Get next counter for this entity type and user
      const counterKey = `${userId}-${entityType}`;
      if (!this.entityCounters.has(counterKey)) {
        // Get highest existing counter from database
        const maxCounterResult = await this.privatePool.query(
          `SELECT anonymized_text FROM anonymization_mappings 
           WHERE user_id = $1 AND entity_type = $2 
           ORDER BY id DESC LIMIT 10`,
          [userId, entityType]
        );

        let maxCounter = 0;
        maxCounterResult.rows.forEach(row => {
          const match = row.anonymized_text.match(/-(\d+)$/);
          if (match) {
            maxCounter = Math.max(maxCounter, parseInt(match[1]));
          }
        });

        this.entityCounters.set(counterKey, maxCounter);
      }

      // Increment counter and generate anonymized text
      const counter = this.entityCounters.get(counterKey) + 1;
      this.entityCounters.set(counterKey, counter);
      
      const anonymizedText = replacementPattern.replace('{counter}', counter.toString().padStart(3, '0'));

      // Store new mapping in database
      const insertResult = await this.privatePool.query(
        `INSERT INTO anonymization_mappings (user_id, original_text, anonymized_text, entity_type, context)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [userId, originalText, anonymizedText, entityType, context]
      );

      return insertResult.rows[0];
    } catch (error) {
      console.error(chalk.red('❌ Failed to get/create mapping:'), error.message);
      // Return a fallback mapping
      return {
        user_id: userId,
        original_text: originalText,
        anonymized_text: `${entityType}-${Date.now()}`,
        entity_type: entityType,
        context
      };
    }
  }

  /**
   * Get all mappings for a user
   * @param {string} userId - User ID
   * @returns {Array} - Array of mappings
   */
  async getMappings(userId) {
    try {
      const result = await this.privatePool.query(
        'SELECT * FROM anonymization_mappings WHERE user_id = $1 ORDER BY created_at DESC',
        [userId]
      );
      return result.rows;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get mappings:'), error.message);
      return [];
    }
  }

  /**
   * Get mappings by entity type
   * @param {string} userId - User ID
   * @param {string} entityType - Entity type
   * @returns {Array} - Array of mappings
   */
  async getMappingsByType(userId, entityType) {
    try {
      const result = await this.privatePool.query(
        'SELECT * FROM anonymization_mappings WHERE user_id = $1 AND entity_type = $2 ORDER BY created_at DESC',
        [userId, entityType]
      );
      return result.rows;
    } catch (error) {
      console.error(chalk.red('❌ Failed to get mappings by type:'), error.message);
      return [];
    }
  }

  /**
   * Reverse anonymization (de-anonymize) text using mappings
   * @param {string} anonymizedText - Anonymized text
   * @param {string} userId - User ID
   * @returns {Object} - De-anonymization result
   */
  async deAnonymizeText(anonymizedText, userId) {
    try {
      const mappings = await this.getMappings(userId);
      let originalText = anonymizedText;

      // Replace anonymized text with original text
      mappings.forEach(mapping => {
        const regex = new RegExp(this.escapeRegExp(mapping.anonymized_text), 'gi');
        originalText = originalText.replace(regex, mapping.original_text);
      });

      return {
        success: true,
        originalText,
        mappingsUsed: mappings.length
      };
    } catch (error) {
      console.error(chalk.red('❌ Text de-anonymization failed:'), error.message);
      return {
        success: false,
        error: error.message,
        originalText: anonymizedText
      };
    }
  }

  /**
   * Anonymize email address in Option 1 format: "Person-XX"@"Company-YYY".com
   * @param {string} email - Email address to anonymize
   * @param {string} userId - User ID for mapping isolation
   * @returns {string} - Anonymized email in Option 1 format
   */
  async anonymizeEmailAddress(email, userId) {
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return email;
    }

    try {
      // Parse email components
      const [localPart, domain] = email.split('@');
      const domainParts = domain.split('.');
      const companyName = domainParts[0]; // e.g., "atriumhq" from "atriumhq.com"
      const tld = domainParts.slice(1).join('.'); // e.g., "com" from "atriumhq.com"

      // Get or create anonymized mappings
      const personMapping = await this.getOrCreateMapping(localPart, 'Person', userId, 'email');
      const companyMapping = await this.getOrCreateMapping(companyName, 'Company', userId, 'email');

      // Extract numbers from anonymized mappings
      const personNumber = personMapping.anonymized_text.match(/\d+/)?.[0] || '001';
      const companyNumber = companyMapping.anonymized_text.match(/\d+/)?.[0] || '001';

      // Format in Option 1 style: "Person-XX"@"Company-YYY".com
      const anonymizedEmail = `"Person-${personNumber}"@"Company-${companyNumber}".${tld}`;

      return anonymizedEmail;
    } catch (error) {
      console.error(chalk.red('❌ Email anonymization failed:'), error.message);
      return email; // Return original on error
    }
  }

  /**
   * Anonymize multiple recipient email addresses in Option 1 format
   * @param {Array} emails - Array of email addresses to anonymize
   * @param {string} userId - User ID for mapping isolation
   * @returns {Array} - Array of anonymized emails in Option 1 format
   */
  async anonymizeRecipientEmails(emails, userId) {
    if (!Array.isArray(emails) || emails.length === 0) {
      return [];
    }

    try {
      const anonymizedEmails = [];
      
      for (const email of emails) {
        if (email && typeof email === 'string' && email.includes('@')) {
          const anonymizedEmail = await this.anonymizeEmailAddress(email, userId);
          anonymizedEmails.push(anonymizedEmail);
        } else {
          // Keep non-email strings as-is (might be display names)
          anonymizedEmails.push(email);
        }
      }

      return anonymizedEmails;
    } catch (error) {
      console.error(chalk.red('❌ Recipient email anonymization failed:'), error.message);
      return emails; // Return original array on error
    }
  }
}
