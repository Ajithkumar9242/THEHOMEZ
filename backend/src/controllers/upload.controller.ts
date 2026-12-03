import { createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import {
  type IApiResponse,
  type IProductImageUploadResponse,
  type IUploadPartnerDocumentResponseDto,
  PartnerDocumentType,
  DocumentReviewStatus,
  DocumentScanStatus,
  ManualSecurityReviewStatus,
} from '@thehomez/shared-types';
import { cloudinaryService, CloudinaryError } from '../services/cloudinary/cloudinary.service.js';
import { cloudinaryPrivateStorageAdapter } from '../services/storage/cloudinary-private-storage.service.js';
import { storageCleanupService } from '../services/storage/storage-cleanup.service.js';
import { validateDocumentSignature } from '../services/storage/file-signature.validator.js';
import { PartnerModel, type IPartnerDocumentItem } from '../models/partner.model.js';
import { PartnerAuditLogModel } from '../models/partner-audit-log.model.js';
import { AuditLogService } from '../services/audit/audit-log.service.js';
import { withTransaction } from '../database/transaction.js';
import { StorageCleanupTriggerReason } from '../models/storage-cleanup-job.model.js';
import { logger } from '../logger/logger.js';

export class UploadController {
  /**
   * Handles single product image upload.
   * Requires STAFF principal and CATALOG_WRITE permission.
   */
  public async uploadProductImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({
          success: false,
          error: {
            code: 'NO_FILE_PROVIDED',
            message:
              'No image file was provided in the multipart request. Expected field name: "file"',
          },
        });
        return;
      }

      const result = await cloudinaryService.uploadProductImage(req.file.buffer, {
        filename: req.file.originalname,
        mimeType: req.file.mimetype,
      });

      logger.info(
        {
          audit: true,
          action: 'PRODUCT_IMAGE_UPLOAD',
          publicId: result.publicId,
          url: result.secureUrl,
          performedBy: req.user?.id,
          correlationId: req.correlationId,
        },
        'Audit: Product image uploaded to Cloudinary',
      );

      const response: IApiResponse<IProductImageUploadResponse> = {
        success: true,
        data: {
          url: result.secureUrl,
          publicId: result.publicId,
          format: result.format,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
        },
      };

      res.status(200).json(response);
    } catch (err) {
      if (err instanceof CloudinaryError) {
        res.status(err.status).json({
          success: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }
      next(err);
    }
  }

  /**
   * Handles deletion of an unreferenced product image asset from Cloudinary.
   */
  public async deleteProductImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const publicId = req.body?.publicId;
      if (!publicId || typeof publicId !== 'string') {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'publicId is required in request body',
          },
        });
        return;
      }

      await cloudinaryService.deleteProductImage(publicId);

      logger.info(
        {
          audit: true,
          action: 'PRODUCT_IMAGE_DELETE',
          publicId,
          performedBy: req.user?.id,
          correlationId: req.correlationId,
        },
        'Audit: Product image deleted from Cloudinary',
      );

      res.status(200).json({
        success: true,
        data: { message: 'Image deleted successfully' },
      });
    } catch (err) {
      if (err instanceof CloudinaryError) {
        res.status(err.status).json({
          success: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }
      next(err);
    }
  }

  /**
   * Handles multipart statutory KYC document upload for partners.
   * Enforces 10 MB limit, binary magic-byte inspection, SHA-256 tamper hash,
   * private authenticated storage delivery, and dual-layer cleanup compensation.
   */
  public async uploadPartnerDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({
          success: false,
          error: {
            code: 'NO_FILE_PROVIDED',
            message: 'No document file was provided in the multipart request. Expected field name: "file"',
          },
        });
        return;
      }

      const partnerId = req.body?.partnerId;
      if (!partnerId || !Types.ObjectId.isValid(partnerId)) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid partnerId is required in multipart form data',
          },
        });
        return;
      }

      const documentType = req.body?.documentType;
      if (!documentType || !Object.values(PartnerDocumentType).includes(documentType)) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: `Valid documentType is required. Must be one of: ${Object.values(PartnerDocumentType).join(', ')}`,
          },
        });
        return;
      }

      const partner = await PartnerModel.findById(partnerId);
      if (!partner) {
        res.status(404).json({
          success: false,
          error: {
            code: 'PARTNER_NOT_FOUND',
            message: `Partner not found with ID ${partnerId}`,
          },
        });
        return;
      }

      // Binary magic-byte inspection (not malware scanning)
      const sigResult = validateDocumentSignature(req.file.buffer);
      if (!sigResult.valid) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_FILE_SIGNATURE',
            message: sigResult.error || 'Unsupported file signature',
          },
        });
        return;
      }

      // Compute SHA-256 hash of raw uploaded bytes
      const sha256Hash = createHash('sha256').update(req.file.buffer).digest('hex');


      // Upload to private authenticated storage
      const uploadResult = await cloudinaryPrivateStorageAdapter.uploadPrivateDocument(
        req.file.buffer,
        {
          partnerId: partner._id.toHexString(),
          documentType,
          originalFilename: req.file.originalname,
          mimeType: sigResult.mimeType!,
          sha256Hash,
          tags: { status: 'PENDING_COMMIT' },
        },
      );

      const docId = new Types.ObjectId();
      const newDoc: IPartnerDocumentItem = {
        _id: docId,
        documentType: documentType as PartnerDocumentType,
        storageKey: uploadResult.storageKey,
        originalFilename: req.file.originalname,
        mimeType: sigResult.mimeType!,
        fileSizeBytes: uploadResult.bytes,
        sha256Hash,
        uploadedAt: new Date(),
        uploadedBy: new Types.ObjectId(req.user!.id),
        status: DocumentReviewStatus.PENDING_REVIEW,
        scanStatus: DocumentScanStatus.PENDING_SCAN,
        scanGeneration: 1,
        manualSecurityReview: {
          status: ManualSecurityReviewStatus.NOT_REVIEWED,
        },
        notes: typeof req.body.notes === 'string' ? req.body.notes.trim() : undefined,
        isDeleted: false,
      };

      // Persist document subdocument, legacy audit, and canonical audit atomically in one transaction.
      // External Cloudinary upload/tag/delete operations remain outside MongoDB transaction boundaries.
      let isAuditStage = false;
      try {
        await withTransaction(async (session) => {
          isAuditStage = false;
          const updateResult = await PartnerModel.updateOne(
            { _id: partnerId },
            { $push: { documents: newDoc } },
            { session },
          );

          if (updateResult.matchedCount === 0) {
            throw new Error(`Partner not found during document attachment (matchedCount === 0)`);
          }

          isAuditStage = true;
          const [legacyAudit] = await PartnerAuditLogModel.create(
            [
              {
                partnerId: partner._id,
                staffUserId: new Types.ObjectId(req.user!.id),
                action: 'PARTNER_DOCUMENT_UPLOADED',
                previousState: {
                  documentCount: partner.documents?.length || 0,
                },
                newState: {
                  documentId: docId,
                  documentType,
                  storageKey: uploadResult.storageKey,
                  sha256Hash,
                  fileSizeBytes: uploadResult.bytes,
                  originalFilename: req.file!.originalname,
                },
                reason: `KYC document ${documentType} uploaded by staff user`,
                metadata: {
                  correlationId: req.correlationId,
                  staffEmail: req.user?.email,
                  ipAddress: req.ip,
                  userAgent: req.get('user-agent'),
                },
              },
            ],
            { session },
          );

          if (!legacyAudit) {
            throw new Error('Failed to record legacy partner audit log');
          }

          await AuditLogService.recordEvent(
            {
              action: 'PARTNER_DOCUMENT_UPLOADED',
              actor: {
                id: req.user!.id,
                type: 'STAFF',
                email: req.user?.email,
              },
              target: {
                entityType: 'PARTNER',
                entityId: partner._id.toString(),
                label: `KYC Document: ${documentType}`,
              },
              reason: `KYC document ${documentType} uploaded by staff user`,
              changes: [
                {
                  field: 'documents',
                  oldValue: null,
                  newValue: docId.toString(),
                },
              ],
              metadata: {
                documentType,
                originalFilename: req.file!.originalname,
                sha256Hash,
                fileSizeBytes: uploadResult.bytes,
                staffEmail: req.user?.email,
                ipAddress: req.ip,
                userAgent: req.get('user-agent'),
                correlationId: req.correlationId,
              },
              timestamp: legacyAudit.createdAt,
              source: {
                collection: 'partner_audit_logs',
                id: legacyAudit._id.toString(),
              },
            },
            { session },
          );
        });
      } catch (txErr) {
        logger.error(
          { err: txErr, partnerId, documentId: docId, storageKey: uploadResult.storageKey, isAuditStage },
          'UploadController: Transactional persistence/audit failed after upload. Executing storage compensation.',
        );

        try {
          await cloudinaryPrivateStorageAdapter.deletePrivateDocument(uploadResult.storageKey);
        } catch (cleanupErr) {
          logger.error(
            { err: cleanupErr, storageKey: uploadResult.storageKey },
            'UploadController: Storage deletion failed during compensation. Registering durable cleanup failure.',
          );
          await storageCleanupService.recordCompensationFailure({
            storageKey: uploadResult.storageKey,
            partnerId,
            documentId: docId,
            triggerReason: StorageCleanupTriggerReason.UPLOAD_FAILED,
            error: (cleanupErr as Error)?.message || 'Compensating storage deletion failed',
          });
        }

        res.status(500).json({
          success: false,
          error: {
            code: isAuditStage ? 'AUDIT_LOG_FAILED' : 'INTERNAL_ERROR',
            message: isAuditStage
              ? 'Mandatory audit event could not be recorded. Document upload has been rolled back.'
              : 'Failed to record document upload. Storage cleanup compensation was triggered.',
          },
        });
        return;
      }

      // Best-effort post-commit tag update (healed by reconciliation if it fails)
      await cloudinaryPrivateStorageAdapter
        .updateObjectTags(uploadResult.storageKey, { status: 'COMMITTED' })
        .catch((tagErr) => {
          logger.warn(
            { err: tagErr, storageKey: uploadResult.storageKey },
            'UploadController: Best-effort COMMITTED tag update failed (will be healed by reconciliation)',
          );
        });

      const response: IApiResponse<IUploadPartnerDocumentResponseDto> = {
        success: true,
        data: {
          document: {
            id: docId.toHexString(),
            documentType: newDoc.documentType,
            originalFilename: newDoc.originalFilename,
            mimeType: newDoc.mimeType,
            fileSizeBytes: newDoc.fileSizeBytes,
            sha256Hash: newDoc.sha256Hash,
            uploadedAt: newDoc.uploadedAt.toISOString(),
            uploadedBy: req.user!.id,
            status: newDoc.status,
            scanStatus: newDoc.scanStatus,
            scanGeneration: newDoc.scanGeneration,
            manualSecurityReview: {
              status: newDoc.manualSecurityReview.status,
            },
            isDeleted: false,
          },
        },
      };

      res.status(201).json(response);
    } catch (err) {
      next(err);
    }
  }
}

export const uploadController = new UploadController();
