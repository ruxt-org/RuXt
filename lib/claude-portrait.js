const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const execFile = require('node:util').promisify(require('node:child_process').execFile);

module.exports = async function createClaudePortrait(bin, body, avatarDir) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ruxt-claude-portrait-'));
  try {
    const role = String(body.role || 'Specialist').slice(0, 120);
    const prompt = [
      'Create a fictional adult RuXt teammate for this portrait brief.',
      JSON.stringify({ role, appearance: String(body.appearance || '').slice(0, 700) }),
      'Use an available Claude image-generation connector or image tool to create a photorealistic square studio headshot with natural lighting and human skin texture.',
      'Do not create an SVG, HTML visual, illustration, cartoon, anime image, avatar icon, text, logo, or watermark.',
      'Save the actual generated PNG as portrait.png in the current working directory. If no image-generation connector is available, return an explicit failure instead of creating a substitute.',
      'Return only JSON with name and appearance after the PNG has been saved.'
    ].join('\n');
    const answer = path.join(dir, 'answer.txt');
    const result = await execFile(bin, ['-p', prompt, '--output-format', 'text'], { cwd: dir, timeout: 300000, maxBuffer: 2 * 1024 * 1024 }).catch((error) => {
      throw Error(error.killed ? 'Claude portrait generation timed out.' : 'Claude could not run portrait generation. Check the Claude CLI sign-in and image connector.');
    });
    const file = path.join(dir, 'portrait.png');
    const stat = await fs.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.size > 20 * 1024 * 1024) throw Error('Claude did not return a portrait. Claude needs an image-generation connector for this option.');
    const bytes = await fs.readFile(file);
    if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw Error('Claude returned an invalid PNG.');
    let metadata = {};
    try { metadata = JSON.parse(String(result.stdout || '').trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, '')); } catch (_) {}
    const filename = 'claude-' + randomUUID() + '.png';
    await fs.mkdir(avatarDir, { recursive: true });
    await fs.writeFile(path.join(avatarDir, filename), bytes, { flag: 'wx', mode: 0o600 });
    return { name: String(metadata.name || role).slice(0, 80), role, appearance: String(metadata.appearance || body.appearance || '').slice(0, 700), image: './agent-avatars/' + filename };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
};
