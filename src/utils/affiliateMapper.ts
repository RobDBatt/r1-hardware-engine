export interface UpgradeRecommendation {
    hardware: string;
    projectedTPSBoost: number;
    affiliateUrl: string;
}

export class AffiliateMapper {
    // Plain, non-affiliate links — R1 Hardware Engine doesn't take a cut of
    // any hardware or cloud-rental recommendation.
    private static readonly REFS: Record<string, string> = {
        'RTX 4090': 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4090/',
        'RTX 6000 Ada': 'https://www.nvidia.com/en-us/design-visualization/rtx-6000/',
        'H100 Cloud': 'https://www.runpod.io/'
    };

    static getRecommendation(currentVramGB: number, targetVramGB: number): UpgradeRecommendation {
        if (targetVramGB > 80) {
            return {
                hardware: 'Rent H100 Cluster (RunPod)',
                projectedTPSBoost: 80,
                affiliateUrl: this.REFS['H100 Cloud']
            };
        } else if (targetVramGB > 24) {
            return {
                hardware: 'Rent A6000 / A40 (RunPod)',
                projectedTPSBoost: 45,
                affiliateUrl: this.REFS['H100 Cloud'] // Route mid-tier cloud needs to RunPod too
            };
        } else {
            return {
                hardware: 'NVIDIA RTX 4090 (24GB)',
                projectedTPSBoost: 25,
                affiliateUrl: this.REFS['RTX 4090']
            };
        }
    }
}
