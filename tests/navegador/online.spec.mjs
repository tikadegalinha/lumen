// Mesas online, com o app de verdade e o Firebase emulado neste computador.
// Cada pessoa tem o próprio navegador, como numa mesa real.
import { readFileSync } from 'node:fs';
import {
  test, expect, irPara, falar, novoPersonagem, naLista, porNoMapa, porCriatura, mapa, token, posicao, clicarCasa,
  criarConta, entrarConta, criarMesa, entrarMesa, abrirMesa, esperarNuvem, noBanco,
} from './base.mjs';

test.describe('conta', () => {
  test('criar conta, sair e entrar de novo; senha errada é explicada', async ({ abrir }) => {
    const p = await abrir({ online: true });
    const email = await criarConta(p, 'Clara');
    await p.locator('[data-on="sair"]').click();
    await expect(p.locator('#form-login')).toBeVisible();
    await entrarConta(p, email, 'senha-errada');
    await expect(p.locator('#aviso')).toContainText('errad');
    await entrarConta(p, email);
    await expect(p.locator('.conta-topo')).toContainText('Clara');
  });

  test('o personagem criado num aparelho aparece no outro', async ({ abrir }) => {
    const pc = await abrir({ online: true });
    const email = await criarConta(pc, 'Davi');
    await novoPersonagem(pc, 'Viajante');
    await esperarNuvem(pc, 'Viajante');
    const celular = await abrir({ online: true });
    await entrarConta(celular, email);
    await irPara(celular, 'personagens');
    await expect(naLista(celular, 'Viajante')).toHaveCount(1);
  });

  test('personagem apagado num aparelho não volta pelo outro', async ({ abrir }) => {
    const pc = await abrir({ online: true });
    const email = await criarConta(pc, 'Davi');
    await novoPersonagem(pc, 'Fantasma');
    await esperarNuvem(pc, 'Fantasma');
    const celular = await abrir({ online: true });
    await entrarConta(celular, email);
    await irPara(celular, 'personagens');
    await expect(naLista(celular, 'Fantasma')).toHaveCount(1);
    await naLista(pc, 'Fantasma').locator('[data-abrir]').click();
    await pc.locator('#ficha [data-apagar]').click();
    await pc.locator('#ficha [data-apagar]').click();
    await expect(naLista(pc, 'Fantasma')).toHaveCount(0);
    await expect(naLista(celular, 'Fantasma')).toHaveCount(0);
    await novoPersonagem(celular, 'Novo'); // faz o outro aparelho gravar também
    await expect(naLista(pc, 'Novo')).toHaveCount(1);
    await expect(naLista(pc, 'Fantasma')).toHaveCount(0);
  });
});

test.describe('entrar na mesa', () => {
  test('pelo código: os dois se veem e o jogador não tem as ferramentas de mestre', async ({ abrir }) => {
    const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    expect(codigo).toMatch(/^[A-Z0-9]{6}$/);
    await irPara(mestre, 'online');
    await expect(mestre.locator('#aba-online')).toContainText('Bia');
    await expect(bia.locator('#aba-online')).toContainText('Mestra');
    await expect(bia.locator('.mesa-online')).toContainText('jogador');
    for (const aba of ['montar', 'mestre']) await expect(bia.locator(`.abas [data-aba="${aba}"]`)).toBeHidden();
    for (const modo of ['desenho', 'nevoa']) await expect(bia.locator(`.ferramentas [data-modo="${modo}"]`)).toBeHidden();
    await expect(mestre.locator('.ferramentas [data-modo="desenho"]')).toBeVisible();
  });

  test('pelo link de convite', async ({ abrir }) => {
    const { codigo } = await abrirMesa(abrir);
    const p = await abrir({ online: true, url: `/?mesa=${codigo}` });
    await criarConta(p, 'Caio');
    await expect(p.locator('.mesa-online .codigo')).toHaveText(codigo);
  });

  test('código que não existe é avisado', async ({ abrir }) => {
    const p = await abrir({ online: true });
    await criarConta(p, 'Caio');
    await p.locator('#on-codigo').fill('ZZZZZ9');
    await p.locator('#form-entrar button').click();
    await expect(p.locator('#aviso')).toContainText('Não existe mesa');
    await expect(p.locator('#selo-online')).toBeHidden();
  });

  test('sair devolve o mapa do próprio aparelho, e a mesa continua na lista', async ({ abrir }) => {
    const { codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await irPara(bia, 'online');
    await bia.locator('[data-on="sair-mesa"]').click();
    await expect(bia.locator('#selo-online')).toBeHidden();
    expect((await mapa(bia)).cols).toBe(24);
    await bia.reload();
    await irPara(bia, 'online');
    await bia.locator(`[data-abrir-mesa="${codigo}"]`).click();
    await expect.poll(async () => (await mapa(bia)).cols).toBe(21);
  });
});

test.describe('mapa ao vivo', () => {
  test('o que o mestre muda aparece para o jogador', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await irPara(mestre, 'montar');
    await mestre.locator('[data-tex="grama"]').click();
    await expect.poll(async () => (await mapa(bia)).tex).toBe('grama');
    await porCriatura(mestre, 'Rato de túnel');
    const inicio = await posicao(mestre, 'Rato de túnel');
    await expect.poll(() => posicao(bia, 'Rato de túnel')).toEqual(inicio);
    await clicarCasa(mestre, inicio);
    await mestre.keyboard.press('ArrowLeft');
    await expect.poll(() => posicao(bia, 'Rato de túnel')).toEqual([inicio[0] - 1, inicio[1]]);
    await mestre.locator('#painel-token [data-tk="remover"]').click();
    await expect.poll(() => token(bia, 'Rato de túnel')).toBeUndefined();
  });

  test('o jogador leva a ficha, põe o token e anda com ele; o mestre acompanha', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await novoPersonagem(bia, 'Aurora');
    await naLista(bia, 'Aurora').locator('[data-levar]').click();
    await expect(naLista(bia, 'Aurora')).toContainText('Na mesa');
    await irPara(mestre, 'personagens');
    await expect(naLista(mestre, 'Aurora')).toContainText('Bia');
    await porNoMapa(bia, 'Aurora');
    const [x, y] = await posicao(bia, 'Aurora');
    await clicarCasa(bia, [x, y]);
    await bia.keyboard.press('ArrowRight');
    await expect.poll(() => posicao(mestre, 'Aurora')).toEqual([x + 1, y]);
    // a vida mudada na ficha chega ao mestre
    await bia.locator('#painel-token [data-tk="ficha"]').click();
    const vida = bia.locator('#ficha [data-recurso="vida"]');
    const antes = Number(await vida.inputValue());
    await bia.locator('#ficha [data-rec="vida"][data-delta="-1"]').click();
    await naLista(mestre, 'Aurora').locator('[data-abrir]').click();
    await expect(mestre.locator('#ficha [data-recurso="vida"]')).toHaveValue(String(antes - 1));
  });

  test('os atalhos vão com a ficha: o mestre vê e rola, e o apagado some dos dois lados', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await novoPersonagem(bia, 'Aurora');
    await naLista(bia, 'Aurora').locator('[data-levar]').click();
    await naLista(bia, 'Aurora').locator('[data-abrir]').click();
    await bia.locator('#ficha [data-editar-atalhos]').click();
    await bia.locator('.janela [name="nome"]').fill('Canto');
    await bia.locator('.janela [name="formula"]').fill('1d1+6');
    await bia.locator('.janela [type="submit"]').click();
    await irPara(mestre, 'personagens');
    await naLista(mestre, 'Aurora').locator('[data-abrir]').click();
    await mestre.locator('#ficha [data-atalho]', { hasText: 'Canto' }).click();
    await expect(bia.locator('#chat-mensagens .rolagem .total')).toHaveText('7');
    await esperarNuvem(bia, 'Canto');
    await bia.getByRole('button', { name: 'Apagar Canto' }).click();
    await expect(mestre.locator('#ficha [data-atalho]')).toHaveCount(0);
    await expect(bia.locator('#ficha [data-atalho]')).toHaveCount(0);
  });

  test('o jogador não mexe no token de outra pessoa', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await porCriatura(mestre, 'Rato de túnel');
    const casa = await posicao(mestre, 'Rato de túnel');
    await expect.poll(() => posicao(bia, 'Rato de túnel')).toEqual(casa);
    await clicarCasa(bia, casa);
    await expect(bia.locator('#painel-token')).toContainText('Rato de túnel');
    await expect(bia.locator('#painel-token [data-tk="remover"], #painel-token [data-tkc]')).toHaveCount(0);
    await bia.keyboard.press('ArrowLeft');
    expect(await posicao(bia, 'Rato de túnel')).toEqual(casa);
    expect(await posicao(mestre, 'Rato de túnel')).toEqual(casa);
  });

  test('token escondido pelo mestre não aparece para o jogador', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await porCriatura(mestre, 'Guardião de musgo');
    const casa = await posicao(mestre, 'Guardião de musgo');
    await expect.poll(() => posicao(bia, 'Guardião de musgo')).toEqual(casa);
    await mestre.locator('#painel-token [data-tkc="oculto"]').check();
    await expect.poll(async () => (await token(bia, 'Guardião de musgo'))?.oculto ?? true).toBe(true);
    await clicarCasa(bia, casa);
    await expect(bia.locator('#painel-token')).toBeHidden();
  });
});

test.describe('conversa', () => {
  test('mensagens e rolagens chegam aos dois lados, na mesma ordem', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await falar(mestre, 'A porta range.');
    await expect(bia.locator('#chat-mensagens')).toContainText('A porta range.');
    await falar(bia, '/r 1d20+3 # Percepção');
    const total = bia.locator('.rolagem', { hasText: 'Percepção' }).locator('.total');
    await expect(mestre.locator('.rolagem', { hasText: 'Percepção' }).locator('.total')).toHaveText(await total.innerText());
    await falar(mestre, 'Você ouve passos.');
    for (const p of [mestre, bia]) {
      await expect(p.locator('#chat-mensagens')).toContainText(/A porta range\.[^]*Percepção[^]*Você ouve passos\./);
    }
  });

  test('sussurro só chega a quem deve', async ({ abrir }) => {
    const { mestre, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
    await expect(mestre.locator('#aba-online')).toContainText('Bia');
    await falar(mestre, '/w Bia o anel é falso');
    await expect(bia.locator('.msg.privado')).toContainText('o anel é falso');
    await falar(mestre, 'fim do segredo');
    await expect(caio.locator('#chat-mensagens')).toContainText('fim do segredo');
    await expect(caio.locator('#chat-mensagens')).not.toContainText('o anel é falso');
  });

  test('uma entrega do mestre abre na tela de quem recebe', async ({ abrir }) => {
    const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await irPara(mestre, 'online');
    await mestre.locator('#aba-online li', { hasText: 'Bia' }).locator('[data-entregar]').click();
    await mestre.locator('#ent-titulo').fill('Carta selada');
    await mestre.locator('#ent-texto').fill('Venha sozinha.');
    await mestre.locator('#form-entrega .primario').click();
    await expect(bia.locator('.janela')).toContainText('Carta selada');
    await expect(bia.locator('.janela')).toContainText('Venha sozinha.');
  });
});

test('combate: o jogador vê de quem é a vez', async ({ abrir }) => {
  const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await porCriatura(mestre, 'Rato de túnel');
  await porCriatura(mestre, 'Guardião de musgo');
  await irPara(mestre, 'combate');
  await mestre.locator('#aba-combate [data-c="todos"]').click();
  await mestre.locator('#aba-combate [data-c="comecar"]').click();
  const vez = (p) => p.locator('#vez b');
  await expect(vez(bia)).toHaveText(await vez(mestre).innerText());
  const primeiro = await vez(mestre).innerText();
  await mestre.locator('#vez [data-c="proximo"]').click();
  await expect(vez(bia)).not.toHaveText(primeiro);
  await mestre.locator('#vez [data-c="proximo"]').click();
  await expect(bia.locator('#vez')).toContainText('Rodada 2');
  await mestre.locator('#aba-combate [data-c="fim"]').click();
  await expect(bia.locator('#vez')).toBeHidden();
});

test('o sistema importado pelo mestre chega ao jogador', async ({ abrir }) => {
  const exemplo = JSON.parse(readFileSync(new URL('../../packs/exemplo-d20.json', import.meta.url)));
  const mestre = await abrir({ online: true });
  await criarConta(mestre, 'Mestra');
  await irPara(mestre, 'pacotes');
  await mestre.locator('#arquivo-pacote').setInputFiles({
    name: 'meu.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...exemplo, id: 'meu-sistema', nome: 'Meu Sistema' })),
  });
  await expect(mestre.locator('#nome-sistema')).toHaveText('Meu Sistema');
  const codigo = await criarMesa(mestre, 'Mesa caseira');
  const bia = await abrir({ online: true });
  await criarConta(bia, 'Bia');
  await entrarMesa(bia, codigo);
  await expect(bia.locator('#nome-sistema')).toHaveText('Meu Sistema');
  await novoPersonagem(bia, 'Aurora');
  await expect(naLista(bia, 'Aurora')).toContainText('Meu Sistema');
});

test('trocar a imagem do mapa não traz o mapa antigo de volta para o mestre', async ({ abrir }) => {
  const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  // ruído deixa a imagem pesada: ela demora a subir, e era aí que o mapa antigo voltava
  const foto = await mestre.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 600;
    const x = c.getContext('2d'), d = x.createImageData(900, 600), b = new Uint32Array(d.data.buffer);
    for (let i = 0; i < b.length; i++) b[i] = 0xff000000 | (Math.random() * 0xffffff);
    x.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.7).split(',')[1];
  });
  await irPara(mestre, 'montar');
  await mestre.locator('#arquivo-fundo').setInputFiles({ name: 'cripta.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(foto, 'base64') });
  await expect.poll(async () => (await mapa(bia)).fundoNome).toBe('cripta.jpg');
  await expect.poll(async () => (await mapa(bia)).fundo?.length).toBeGreaterThan(50000);
  const m = await mapa(mestre);
  expect(m.fundoNome).toBe('cripta.jpg');
  expect(m.fundo).toBe((await mapa(bia)).fundo);
});

test.describe('dano entre jogadores e mestre', () => {
  // tokens lado a lado e dados sempre altos, para o ataque alcançar e acertar
  const encostar = async (mestre, a, b) => mestre.evaluate(async ([a, b]) => {
    const { estado, mudou } = await import('/js/store.js');
    const [x, y] = [a, b].map((n) => estado.mesa.tokens.find((t) => t.nome === n));
    Object.assign(x, { x: 8, y: 6 }); Object.assign(y, { x: 9, y: 6 });
    mudou('mesa');
  }, [a, b]);
  const dadosAltos = (p) => p.evaluate(() => { const real = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = (a) => (a instanceof Uint32Array ? a.fill(0xfffffff) : real(a)); });
  const comToken = async (p, nome) => {
    await novoPersonagem(p, nome);
    await naLista(p, nome).locator('[data-levar]').click();
    await expect(naLista(p, nome)).toContainText('Na mesa');
    await porNoMapa(p, nome);
  };
  const atacar = async (p, quem, alvo) => {
    await clicarCasa(p, await posicao(p, quem));
    await p.locator('#painel-token [data-tk-atk]').first().click();
    await p.evaluate(() => document.querySelector('#btn-enquadrar').click());
    await clicarCasa(p, await posicao(p, alvo));
  };
  const pedir = (p, nome, valor) => p.evaluate(async ([nome, valor]) => {
    const { estado } = await import('/js/store.js');
    (await import('/js/nuvem.js')).pedirDano(estado.mesa.tokens.find((t) => t.nome === nome), valor);
  }, [nome, valor]);
  const pv = async (p, nome) => (await token(p, nome))?.pv;

  test('o ataque do jogador tira a vida do monstro na tela de todos', async ({ abrir }) => {
    const { mestre, codigo, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
    await porCriatura(mestre, 'Guardião de musgo');
    await comToken(bia, 'Aurora');
    await expect.poll(() => token(mestre, 'Aurora')).toBeTruthy();
    await encostar(mestre, 'Aurora', 'Guardião de musgo');
    await expect.poll(() => posicao(bia, 'Aurora')).toEqual([8, 6]);
    const cheio = await pv(mestre, 'Guardião de musgo');
    await dadosAltos(bia);
    await atacar(bia, 'Aurora', 'Guardião de musgo');
    await expect(bia.locator('#chat-mensagens')).toContainText('de dano');
    await expect.poll(() => pv(mestre, 'Guardião de musgo')).toBeLessThan(cheio);
    const depois = await pv(mestre, 'Guardião de musgo');
    for (const p of [bia, caio]) await expect.poll(() => pv(p, 'Guardião de musgo')).toBe(depois);
    for (const p of [mestre, bia, caio]) {
      await expect(p.locator('.msg.sistema', { hasText: `levou ${cheio - depois} de dano (${depois}/${cheio})` })).toHaveCount(1);
    }
    expect((await noBanco(mestre, 'listar', `mesas/${codigo}/danos`)).docs).toEqual([]);
  });

  test('o dano de um ataque secreto muda a vida, mas o texto não chega aos outros jogadores', async ({ abrir }) => {
    const { mestre, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
    await porCriatura(mestre, 'Guardião de musgo');
    await comToken(bia, 'Aurora');
    await expect.poll(() => token(mestre, 'Aurora')).toBeTruthy();
    await encostar(mestre, 'Aurora', 'Guardião de musgo');
    await expect.poll(() => posicao(bia, 'Aurora')).toEqual([8, 6]);
    const cheio = await pv(mestre, 'Guardião de musgo');
    await irPara(bia, 'chat');
    await bia.locator('#btn-secreta').click();
    await dadosAltos(bia);
    await atacar(bia, 'Aurora', 'Guardião de musgo');
    await expect.poll(() => pv(caio, 'Guardião de musgo')).toBeLessThan(cheio);
    await expect(mestre.locator('.msg.sistema', { hasText: 'de dano' })).toContainText('🔒');
    await expect(bia.locator('.msg.rolagem.privado')).toContainText('de dano');
    await falar(mestre, 'fim');
    await expect(caio.locator('#chat-mensagens')).toContainText('fim');
    await expect(caio.locator('#chat-mensagens')).not.toContainText('de dano');
  });

  test('dois jogadores acertando juntos somam o dano, sem perder o que o mestre está fazendo', async ({ abrir }) => {
    const { mestre, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
    await porCriatura(mestre, 'Guardião de musgo');
    const cheio = await pv(mestre, 'Guardião de musgo');
    for (const p of [bia, caio]) await expect.poll(() => pv(p, 'Guardião de musgo')).toBe(cheio);
    const [x, y] = await posicao(mestre, 'Guardião de musgo');
    await clicarCasa(mestre, [x, y]);
    await Promise.all([pedir(bia, 'Guardião de musgo', 2), pedir(caio, 'Guardião de musgo', 3), pedir(bia, 'Guardião de musgo', 1), mestre.keyboard.press('ArrowLeft')]);
    for (const p of [mestre, bia, caio]) {
      await expect.poll(() => pv(p, 'Guardião de musgo')).toBe(cheio - 6);
      await expect.poll(() => posicao(p, 'Guardião de musgo')).toEqual([x - 1, y]);
    }
  });

  test('dano no personagem de outro jogador chega à ficha dele', async ({ abrir }) => {
    const { mestre, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
    await comToken(bia, 'Aurora');
    await expect.poll(() => token(caio, 'Aurora')).toBeTruthy();
    await expect.poll(() => token(mestre, 'Aurora')).toBeTruthy();
    const vida = (p) => p.evaluate(async () => (await import('/js/store.js')).estado.personagens.find((x) => x.nome === 'Aurora')?.recursos.vida);
    const antes = await vida(bia);
    await expect.poll(() => vida(mestre)).toBe(antes);
    await pedir(caio, 'Aurora', 2);
    for (const p of [mestre, bia, caio]) await expect.poll(() => vida(p)).toBe(antes - 2);
  });

  test('com o mestre fora, o dano espera e entra uma vez quando ele volta', async ({ abrir }) => {
    const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
    await porCriatura(mestre, 'Guardião de musgo');
    const cheio = await pv(mestre, 'Guardião de musgo');
    await expect.poll(() => pv(bia, 'Guardião de musgo')).toBe(cheio);
    await irPara(mestre, 'online');
    await mestre.locator('[data-on="sair-mesa"]').click();
    await expect(mestre.locator('#selo-online')).toBeHidden();
    await pedir(bia, 'Guardião de musgo', 4);
    await mestre.locator(`[data-abrir-mesa="${codigo}"]`).click();
    for (const p of [mestre, bia]) await expect.poll(() => pv(p, 'Guardião de musgo')).toBe(cheio - 4);
    await expect.poll(async () => (await noBanco(mestre, 'listar', `mesas/${codigo}/danos`)).docs).toEqual([]);
    await expect(bia.locator('.msg.sistema', { hasText: 'levou 4 de dano' })).toHaveCount(1);
  });
});

test('o que cada um acabou de fazer não some quando chega uma mudança de outra pessoa', async ({ abrir }) => {
  const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  const por = (p, nome) => p.evaluate(async (nome) => {
    const { estado, mudou } = await import('/js/store.js');
    estado.mesa.tokens.push({ id: `t_${nome}`, nome, x: 1, y: 1, tam: 1, lado: 'neutro', condicoes: [], dono: (await import('/js/nuvem.js')).NUVEM.user.uid });
    mudou('mesa');
  }, nome);
  const nomes = [];
  for (let i = 0; i < 6; i++) { // desencontrados de propósito, para um chegar enquanto o outro ainda não foi mandado
    nomes.push(`M${i}`, `B${i}`);
    await por(mestre, `M${i}`); await bia.waitForTimeout(40 * i); await por(bia, `B${i}`); await bia.waitForTimeout(120);
  }
  for (const p of [mestre, bia]) await expect.poll(async () => (await mapa(p)).tokens.map((t) => t.nome).sort()).toEqual([...nomes].sort());
});
