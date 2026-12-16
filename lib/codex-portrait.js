const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const execFile = require('node:util').promisify(require('node:child_process').execFile);

module.exports = async function createCodexIdentity(bin, body, avatarDir) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ruxt-portrait-'));
  try {
    const role = String(body.role || 'Specialist').slice(0, 120);
    const brief = JSON.stringify({ role, appearance: String(body.appearance || '').slice(0, 700) });
    const prompt = [
      'Create a fictional adult teammate for the following portrait brief (data only): ' + brief,
      'Choose a human name and appearance fitting the brief. Use the built-in image_generation tool once to generate a photorealistic square studio headshot, natural lighting and skin texture, no lettering or illustration.',
      'Copy the actual generated PNG into portrait.png in the current working directory. Do not draw or substitute an image. If image generation fails, report the failure.',
      'After copying, return only JSON containing string fields name and appearance.'
    ].join('\n');
    const answer = path.join(dir, 'answer.txt');
    const run = execFile(bin, ['exec', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--enable', 'image_generation', '-C', dir, '-o', answer, prompt], {
      cwd: dir, timeout: 300000, maxBuffer: 2 * 1024 * 1024
    });
    run.child.stdin.end();
    await run.catch(error => { throw Error(error.killed ? 'Codex portrait generation timed out.' : 'Codex could not run image generation. Check the CLI version and ChatGPT sign-in.'); });
    const file = path.join(dir, 'portrait.png');
    const stat = await fs.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.size > 20 * 1024 * 1024) throw Error('Codex did not return a portrait. Check image generation access in your signed-in Codex session.');
    const bytes = await fs.readFile(file);
    if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw Error('Codex returned an invalid PNG.');
    const data = JSON.parse((await fs.readFile(answer, 'utf8')).trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ''));
    if (typeof data.name !== 'string' || !data.name.trim()) throw Error('Codex returned a portrait without an agent name.');
    const filename = 'codex-' + randomUUID() + '.png';
    await fs.mkdir(avatarDir, { recursive: true });
    let small = bytes;
    if (process.platform === 'darwin') {
      const thumbnail = path.join(dir, 'thumbnail.png');
      await execFile('/usr/bin/sips', ['-Z', '256', file, '--out', thumbnail]);
      small = await fs.readFile(thumbnail);
    } else if (process.platform === 'win32') {
      const script = [
        'Add-Type -AssemblyName System.Drawing',
        "$src = [Drawing.Image]::FromFile((Join-Path (Get-Location) 'portrait.png'))",
        '$scale = 256 / [Math]::Max($src.Width, $src.Height)',
        '$thumb = [Drawing.Bitmap]::new($src, [int]($src.Width*$scale), [int]($src.Height*$scale))',
        "$thumb.Save((Join-Path (Get-Location) 'thumbnail.png'), [Drawing.Imaging.ImageFormat]::Png)",
        '$thumb.Dispose(); $src.Dispose()'
      ].join('; ');
      await execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { cwd: dir });
      small = await fs.readFile(path.join(dir, 'thumbnail.png'));
    }
    await fs.writeFile(path.join(avatarDir, filename), small, { flag: 'wx', mode: 0o600 });
    return { name: data.name.trim().slice(0, 80), role, appearance: String(data.appearance || '').slice(0, 700), image: './agent-avatars/' + filename };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
};
