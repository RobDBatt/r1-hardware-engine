import { AuthorityDecision } from '../types/authority';

/**
 * Computes whether an authority decision would be resolved by Premium (ENFORCED) mode.
 * A decision is Premium Resolvable if:
 * 1. The ADVISORY decision is a DENY.
 * 2. The ENFORCED (Premium) decision is NOT a DENY (either ALLOW or DOWNGRADED).
 * 
 * @param advisory The decision result in ADVISORY mode.
 * @param enforced The decision result in ENFORCED mode.
 * @returns boolean True if premium resolves the deny.
 */
export function computePremiumResolves(advisory: AuthorityDecision, enforced: AuthorityDecision): boolean {
    if (advisory.status !== 'DENY') {
        return false;
    }

    // Advisory is DENY. Check if Premium fixes it.
    if (enforced.status === 'ALLOW' || enforced.status === 'DOWNGRADED') {
        return true;
    }

    return false;
}
