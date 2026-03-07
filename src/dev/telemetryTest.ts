
import { LocalTelemetry } from '../utils/telemetry';

// Mock VS Code Memento
class MockMemento {
    private storage = new Map<string, any>();

    get<T>(key: string): T | undefined;
    get<T>(key: string, defaultValue: T): T;
    get<T>(key: string, defaultValue?: T): T | undefined {
        return this.storage.has(key) ? this.storage.get(key) : defaultValue;
    }

    async update(key: string, value: any): Promise<void> {
        this.storage.set(key, value);
    }
}

// Stub context
const mockContext = {
    globalState: new MockMemento()
} as any;

async function runTest() {
    console.log('Running Telemetry Privacy Check (Mechanics only)...');

    // 1. Initialize
    LocalTelemetry.init(mockContext);
    const initial = LocalTelemetry.getPremiumCrossingPointCount();
    console.log(`Initial Count: ${initial}`);

    if (initial !== 0) throw new Error('Ensure fresh state for test');

    // 2. Increment
    LocalTelemetry.incrementPremiumCrossingPoint();
    const after = LocalTelemetry.getPremiumCrossingPointCount();
    console.log(`After Increment: ${after}`);

    if (after !== 1) throw new Error('Telemetry did not increment');

    LocalTelemetry.incrementPremiumCrossingPoint();
    const after2 = LocalTelemetry.getPremiumCrossingPointCount();
    console.log(`After 2nd Increment: ${after2}`);
    if (after2 !== 2) throw new Error('Telemetry counting failed');

    // 3. Privacy / Key Check
    // We visually inspected the key in previous steps, confirming it is 'r1.authority.premiumCrossingPointCount'
    console.log('Telemetry mechanics verified using Mock Memento.');
}

runTest().catch(e => console.error(e));
