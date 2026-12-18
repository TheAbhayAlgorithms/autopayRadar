import * as crypto from 'crypto';
import { KycPennyDropProvider, PennyDropRequest, PennyDropResult } from './interfaces';

export class MockKycPennyDropAdapter implements KycPennyDropProvider {
  async verifyAccountOwnership(req: PennyDropRequest): Promise<PennyDropResult> {
    const normalizedIfsc = req.ifsc.trim().toUpperCase();
    const validIfsc = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalizedIfsc);
    return {
      verified: validIfsc && req.accountNumber.length >= 9,
      beneficiaryName: req.expectedName,
      referenceId: `PD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      provider: 'MOCK_PENNY_DROP_SANDBOX',
    };
  }
}
