// Serves the agent install scripts with this server's own address filled in.
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const router = express.Router();
const dir = process.env.AGENT_DIR || path.join(__dirname, '../../../agent');

function render(name) {
    const appUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
    if (!/^https?:\/\/[A-Za-z0-9.\-:\[\]]+$/.test(appUrl)) {
        throw new Error('APP_URL must look like https://monitor.example.com');
    }
    let text = fs.readFileSync(path.join(dir, name), 'utf8').split('__APP_URL__').join(appUrl);
    if (name === 'install.sh') {
        const sha = crypto.createHash('sha256').update(render('agent.sh')).digest('hex');
        text = text.split('__AGENT_SHA256__').join(sha);
    }
    return text;
}

router.get(['/install.sh', '/agent.sh', '/uninstall.sh', '/install'], (req, res) => {
    try {
        const name = req.path === '/install' ? 'install.sh' : req.path.slice(1);
        res.type('text/x-shellscript').send(render(name));
    } catch (error) {
        console.error('Agent script error:', error.message);
        res.status(500).type('text/plain').send('echo "BoxWatch server is misconfigured: check APP_URL"; exit 1\n');
    }
});

module.exports = router;
