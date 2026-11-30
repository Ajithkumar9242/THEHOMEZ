import { describe, it, expect } from 'vitest';
import {
  tokenizeFieldName,
  isSensitiveField,
  sanitizeAuditChanges,
  sanitizeAuditMetadata,
  DENIED_PATTERNS,
} from '../src/services/audit/audit-redaction.js';

describe('Audit Redaction PII Protection & Field Name Tokenization', () => {
  describe('tokenizeFieldName', () => {
    it('should properly break camelCase into constituent lowercase words', () => {
      expect(tokenizeFieldName('businessName')).toEqual(['business', 'name']);
      expect(tokenizeFieldName('businessAddress')).toEqual(['business', 'address']);
      expect(tokenizeFieldName('ssnNumber')).toEqual(['ssn', 'number']);
      expect(tokenizeFieldName('userSsn')).toEqual(['user', 'ssn']);
      expect(tokenizeFieldName('userSSN')).toEqual(['user', 'ssn']);
      expect(tokenizeFieldName('socialSecurityNumber')).toEqual(['social', 'security', 'number']);
    });

    it('should properly break snake_case, kebab-case, brackets, and dots', () => {
      expect(tokenizeFieldName('operator_ssn')).toEqual(['operator', 'ssn']);
      expect(tokenizeFieldName('ssn_value')).toEqual(['ssn', 'value']);
      expect(tokenizeFieldName('social_security')).toEqual(['social', 'security']);
      expect(tokenizeFieldName('documents[0].operator_ssn')).toEqual(['documents', '0', 'operator', 'ssn']);
      expect(tokenizeFieldName('user.details.ssn')).toEqual(['user', 'details', 'ssn']);
      expect(tokenizeFieldName('business-phone')).toEqual(['business', 'phone']);
    });
  });

  describe('isSensitiveField', () => {
    it('should NOT reject non-sensitive composite words like businessName and businessAddress', () => {
      expect(isSensitiveField('businessName')).toBe(false);
      expect(isSensitiveField('businessAddress')).toBe(false);
      expect(isSensitiveField('companyName')).toBe(false);
      expect(isSensitiveField('deliveryMode')).toBe(false);
      expect(isSensitiveField('legalName')).toBe(false);
    });

    it('should strictly reject all SSN and Social Security variants', () => {
      const sensitiveSsnFields = [
        'ssn',
        'ssnNumber',
        'ssn_value',
        'operator_ssn',
        'userSsn',
        'userSSN',
        'socialSecurityNumber',
        'social_security',
        'socialSecurity',
        'social_security_num',
        'operatorSocialSecurity',
        'documents[0].ssn',
        'documents[0].operator_ssn',
      ];

      for (const field of sensitiveSsnFields) {
        expect(isSensitiveField(field)).toBe(true);
      }
    });

    it('should strictly reject phone numbers and credentials', () => {
      expect(isSensitiveField('phone')).toBe(true);
      expect(isSensitiveField('business_phone')).toBe(true);
      expect(isSensitiveField('businessPhone')).toBe(true);
      expect(isSensitiveField('staffPhone')).toBe(true);
      expect(isSensitiveField('mobile')).toBe(true);
      expect(isSensitiveField('password')).toBe(true);
      expect(isSensitiveField('token')).toBe(true);
      expect(isSensitiveField('secret')).toBe(true);
    });
  });

  describe('sanitizeAuditChanges', () => {
    it('should permit businessName and businessAddress in change sets', () => {
      const sanitized = sanitizeAuditChanges([
        { field: 'businessName', oldValue: 'Old Corp', newValue: 'New Corp' },
        { field: 'businessAddress', oldValue: '100 Old Rd', newValue: '200 New Rd' },
        { field: 'legalName', oldValue: 'Old Corp Ltd', newValue: 'New Corp Ltd' },
      ]);

      expect(sanitized).toEqual([
        { field: 'businessName', oldValue: 'Old Corp', newValue: 'New Corp' },
        { field: 'businessAddress', oldValue: '100 Old Rd', newValue: '200 New Rd' },
        { field: 'legalName', oldValue: 'Old Corp Ltd', newValue: 'New Corp Ltd' },
      ]);
    });

    it('should throw an error if any SSN variant is included in changes', () => {
      const rejectedVariants = [
        'ssn',
        'ssnNumber',
        'ssn_value',
        'operator_ssn',
        'userSsn',
        'socialSecurityNumber',
        'social_security',
      ];

      for (const field of rejectedVariants) {
        expect(() => {
          sanitizeAuditChanges([
            { field, oldValue: '123-45-6789', newValue: '987-65-4321' },
          ]);
        }).toThrow(new RegExp(`Sensitive field "${field}" is forbidden in audit changes`));
      }
    });

    it('should throw an error if business_phone or phone is included in changes', () => {
      expect(() => {
        sanitizeAuditChanges([
          { field: 'business_phone', oldValue: '+919999999999', newValue: '+918888888888' },
        ]);
      }).toThrow(/Sensitive field "business_phone" is forbidden in audit changes/);

      expect(() => {
        sanitizeAuditChanges([
          { field: 'phone', oldValue: '+919999999999', newValue: '+918888888888' },
        ]);
      }).toThrow(/Sensitive field "phone" is forbidden in audit changes/);
    });
  });

  describe('sanitizeAuditMetadata', () => {
    it('should permit allowed metadata keys and strip disallowed or sensitive keys', () => {
      const metadata = sanitizeAuditMetadata({
        companyName: 'Acme Builders',
        correlationId: 'req-abc-123',
        business_phone: '+919999999999',
        ssnNumber: '123-45-6789',
        unrecognizedRandomKey: 'some value',
      });

      expect(metadata).toEqual({
        companyName: 'Acme Builders',
        correlationId: 'req-abc-123',
      });
    });
  });
});
