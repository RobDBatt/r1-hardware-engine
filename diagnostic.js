const { exec } = require('child_process');
const { promisify } = require('util');
const os = require('os');

const execAsync = promisify(exec);

async function scan() {
    console.log('Starting Diagnostic Hardware Scan...');
    const platform = os.platform();
    console.log(`Detected Platform: ${platform}`);

    if (platform === 'win32' || platform === 'linux') {
        await scanNvidia();
    } else if (platform === 'darwin') {
        await scanMac();
    } else {
        console.log('Unsupported or fallback platform.');
    }
}

async function scanNvidia() {
    try {
        console.log('Executing nvidia-smi...');
        const command = 'nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader,nounits';
        console.log(`Command: ${command}`);

        const { stdout } = await execAsync(command);
        console.log('Raw Output:', stdout.trim());

        const lines = stdout.trim().split('\n');
        if (lines.length === 0 || !lines[0].includes(',')) {
            throw new Error('Invalid nvidia-smi output');
        }

        const [name, total, free] = lines[0].split(',').map(s => s.trim());
        const vramTotalGB = parseFloat(total) / 1024;
        const vramFreeGB = parseFloat(free) / 1024;

        console.log('--------------------------------');
        console.log('✅ GPU Detected: ' + name);
        console.log(`✅ Total VRAM:   ${vramTotalGB.toFixed(2)} GB`);
        console.log(`✅ Free VRAM:    ${vramFreeGB.toFixed(2)} GB`);
        console.log('--------------------------------');

    } catch (error) {
        console.error('❌ NVIDIA Scan Failed:', error.message);
        if (error.code === 'ENOENT') {
            console.error('   (nvidia-smi not found in PATH)');
        }
    }
}

async function scanMac() {
    try {
        console.log('Executing Mac sysctl checks...');

        // Check if Apple Silicon
        const { stdout: cpuInfo } = await execAsync('sysctl -n machdep.cpu.brand_string');
        const isAppleSilicon = cpuInfo.includes('Apple');
        console.log(`CPU: ${cpuInfo.trim()} (Apple Silicon: ${isAppleSilicon})`);

        // Get total memory
        const { stdout: memInfo } = await execAsync('sysctl -n hw.memsize');
        const totalMemoryGB = parseInt(memInfo) / (1024 ** 3);
        console.log(`Total System Memory: ${totalMemoryGB.toFixed(2)} GB`);

        // Get GPU info
        const { stdout: gpuInfo } = await execAsync('system_profiler SPDisplaysDataType');
        const gpuLines = gpuInfo.split('\n');
        const gpuModel = gpuLines.find(line => line.includes('Chipset Model'))?.split(':')[1].trim() || 'Apple GPU';
        console.log(`GPU Model: ${gpuModel}`);

        console.log('--------------------------------');
        console.log('✅ Hardware Scan Complete');
        console.log(`✅ Model: ${gpuModel}`);
        console.log(`✅ RAM:   ${totalMemoryGB.toFixed(2)} GB`);
        console.log('--------------------------------');

    } catch (error) {
        console.error('❌ Mac Scan Failed:', error);
    }
}

scan().catch(console.error);
