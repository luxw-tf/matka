import * as anchor from '@coral-xyz/anchor';
import { Program, BN } from '@coral-xyz/anchor';
import { Matka } from '../target/types/matka';
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
} from '@solana/web3.js';
import { expect } from 'chai';

describe('matka', () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Matka as Program<Matka>;
  const deployer = (provider.wallet as anchor.Wallet).payer;

  // PDA helpers
  function houseVaultPda(): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from('house_vault')],
      program.programId
    );
  }

  function gameSessionPda(player: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from('game_session'), player.toBuffer()],
      program.programId
    );
  }

  // Airdrop helper
  async function airdrop(pubkey: PublicKey, sol: number) {
    const sig = await provider.connection.requestAirdrop(
      pubkey,
      sol * LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(sig, 'confirmed');
  }

  // ─── Test 1: initialize_house ────────────────────────────────────────────
  it('initializes house vault', async () => {
    const [houseVault] = houseVaultPda();
    await program.methods
      .initializeHouse()
      .accounts({
        authority: deployer.publicKey,
        houseVault,
        systemProgram: SystemProgram.programId,
      })
      .signers([deployer])
      .rpc();

    const vault = await program.account.houseVault.fetch(houseVault);
    expect(vault.authority.toBase58()).to.equal(deployer.publicKey.toBase58());
    expect(vault.totalVolume.toNumber()).to.equal(0);
    expect(vault.totalPayouts.toNumber()).to.equal(0);
  });

  // ─── Test 2: start_game deducts bet ─────────────────────────────────────
  it('starts a game and deducts bet from player', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);

    const [houseVault] = houseVaultPda();
    // Fund house for 3x payouts
    await airdrop(houseVault, 5);

    const [gameSession] = gameSessionPda(player.publicKey);
    const BET = new BN(10_000_000); // 0.01 SOL

    const balanceBefore = await provider.connection.getBalance(player.publicKey);

    await program.methods
      .startGame(BET, 42)
      .accounts({
        player: player.publicKey,
        houseVault,
        gameSession,
        systemProgram: SystemProgram.programId,
      })
      .signers([player])
      .rpc();

    const balanceAfter = await provider.connection.getBalance(player.publicKey);
    expect(balanceBefore - balanceAfter).to.be.greaterThan(BET.toNumber() - 10_000); // allow tx fee

    const session = await program.account.gameSession.fetch(gameSession);
    expect(session.betAmount.toNumber()).to.equal(BET.toNumber());
    expect(session.targetNumber).to.equal(42);
    expect(session.currentRound).to.equal(1);
    expect(Object.keys(session.state)[0]).to.equal('waitingForVrf');
  });

  // ─── Test 3: fulfill_randomness places card layout ───────────────────────
  it('fulfills randomness and sets card layout', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);

    await program.methods.startGame(new BN(10_000_000), 7).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    // Known random_bytes: target_card_index = random_bytes[0] % 3 = 1 (byte 0 = 4)
    const randomBytes = new Uint8Array(32);
    randomBytes[0] = 4; // 4 % 3 = 1 → target goes to index 1
    randomBytes[1] = 99; // decoy1 = (99 % 100) + 1 = 100  ≠ 7 ✓
    randomBytes[16] = 50; // decoy2 = (50 % 100) + 1 = 51  ≠ 7, ≠ 100 ✓

    await program.methods
      .fulfillRandomness(Array.from(randomBytes))
      .accounts({ player: player.publicKey, gameSession })
      .rpc();

    const session = await program.account.gameSession.fetch(gameSession);
    expect(Object.keys(session.state)[0]).to.equal('playing');
    expect(session.cardLayout[1]).to.equal(7); // target at index 1
    expect(session.targetCardIndex).to.equal(1);
    expect(session.cardLayout[0]).not.to.equal(7);
    expect(session.cardLayout[2]).not.to.equal(7);
  });

  // ─── Test 4: correct card pick → RoundWon ───────────────────────────────
  it('correct card pick on round 1 → RoundWon state', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);

    await program.methods.startGame(new BN(10_000_000), 33).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    // target → index 0
    const rb = new Uint8Array(32); rb[0] = 3; // 3 % 3 = 0
    await program.methods.fulfillRandomness(Array.from(rb)).accounts({ player: player.publicKey, gameSession }).rpc();

    await program.methods.selectCard(0).accounts({
      player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    const session = await program.account.gameSession.fetch(gameSession);
    expect(Object.keys(session.state)[0]).to.equal('roundWon');
  });

  // ─── Test 5: wrong card pick → Lost ─────────────────────────────────────
  it('wrong card pick → Lost state, house keeps bet', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);

    await program.methods.startGame(new BN(10_000_000), 50).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    const rb = new Uint8Array(32); rb[0] = 3; // target at index 0
    await program.methods.fulfillRandomness(Array.from(rb)).accounts({ player: player.publicKey, gameSession }).rpc();

    // Pick index 1 (wrong)
    await program.methods.selectCard(1).accounts({
      player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    const session = await program.account.gameSession.fetch(gameSession);
    expect(Object.keys(session.state)[0]).to.equal('lost');
  });

  // ─── Test 6: cashout after round 1 → receives 1x bet ────────────────────
  it('cashout after round 1 → receives 1x bet', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);
    const BET = new BN(10_000_000);

    await program.methods.startGame(BET, 11).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    const rb = new Uint8Array(32); rb[0] = 3; // target at 0
    await program.methods.fulfillRandomness(Array.from(rb)).accounts({ player: player.publicKey, gameSession }).rpc();

    await program.methods.selectCard(0).accounts({
      player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    const balBefore = await provider.connection.getBalance(player.publicKey);
    await program.methods.cashout().accounts({
      player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();
    const balAfter = await provider.connection.getBalance(player.publicKey);

    // Should receive ~1x bet (minus tiny tx fee)
    expect(balAfter - balBefore).to.be.closeTo(BET.toNumber(), 20_000);

    const session = await program.account.gameSession.fetch(gameSession);
    expect(Object.keys(session.state)[0]).to.equal('cashedOut');
  });

  // ─── Test 7: cashout after round 2 → receives 2x bet ────────────────────
  it('cashout after round 2 → receives 2x bet', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 10);
    const [gameSession] = gameSessionPda(player.publicKey);
    const BET = new BN(10_000_000);

    await program.methods.startGame(BET, 22).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    const rb0 = new Uint8Array(32); rb0[0] = 3;
    await program.methods.fulfillRandomness(Array.from(rb0)).accounts({ player: player.publicKey, gameSession }).rpc();
    await program.methods.selectCard(0).accounts({ player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId }).signers([player]).rpc();

    // Continue to round 2
    await program.methods.continueToNextRound().accounts({ player: player.publicKey, gameSession }).signers([player]).rpc();

    const rb1 = new Uint8Array(32); rb1[0] = 3;
    await program.methods.fulfillRandomness(Array.from(rb1)).accounts({ player: player.publicKey, gameSession }).rpc();
    await program.methods.selectCard(0).accounts({ player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId }).signers([player]).rpc();

    const balBefore = await provider.connection.getBalance(player.publicKey);
    await program.methods.cashout().accounts({ player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId }).signers([player]).rpc();
    const balAfter = await provider.connection.getBalance(player.publicKey);

    expect(balAfter - balBefore).to.be.closeTo(BET.toNumber() * 2, 50_000);
  });

  // ─── Test 8: win all 3 rounds → 3x auto-paid ────────────────────────────
  it('win all 3 rounds → receives 3x bet automatically', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 10);
    const [gameSession] = gameSessionPda(player.publicKey);
    const BET = new BN(10_000_000);

    const rb = new Uint8Array(32); rb[0] = 3;

    await program.methods.startGame(BET, 99).accounts({ player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId }).signers([player]).rpc();
    await program.methods.fulfillRandomness(Array.from(rb)).accounts({ player: player.publicKey, gameSession }).rpc();
    await program.methods.selectCard(0).accounts({ player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId }).signers([player]).rpc();

    await program.methods.continueToNextRound().accounts({ player: player.publicKey, gameSession }).signers([player]).rpc();
    await program.methods.fulfillRandomness(Array.from(rb)).accounts({ player: player.publicKey, gameSession }).rpc();
    await program.methods.selectCard(0).accounts({ player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId }).signers([player]).rpc();

    await program.methods.continueToNextRound().accounts({ player: player.publicKey, gameSession }).signers([player]).rpc();
    await program.methods.fulfillRandomness(Array.from(rb)).accounts({ player: player.publicKey, gameSession }).rpc();

    const balBefore = await provider.connection.getBalance(player.publicKey);
    // Round 3 selectCard auto-pays 3x
    await program.methods.selectCard(0).accounts({ player: player.publicKey, gameSession, houseVault, systemProgram: SystemProgram.programId }).signers([player]).rpc();
    const balAfter = await provider.connection.getBalance(player.publicKey);

    expect(balAfter - balBefore).to.be.closeTo(BET.toNumber() * 3, 50_000);

    const session = await program.account.gameSession.fetch(gameSession);
    expect(Object.keys(session.state)[0]).to.equal('gameWon');
  });

  // ─── Test 9: cannot start new game with active session ──────────────────
  it('cannot start new game with active session', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 3);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);

    await program.methods.startGame(new BN(10_000_000), 5).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    // Second start should fail
    try {
      await program.methods.startGame(new BN(10_000_000), 5).accounts({
        player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
      }).signers([player]).rpc();
      expect.fail('Expected error');
    } catch (e: unknown) {
      expect((e as Error).message).to.include('ActiveGameExists');
    }
  });

  // ─── Test 10: expired VRF → player refunded ─────────────────────────────
  it('expired game in WaitingForVrf state refunds player', async () => {
    // Note: We cannot fast-forward time on localnet easily.
    // This test verifies the expire_game instruction rejects if not expired.
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const caller = Keypair.generate();
    await airdrop(caller.publicKey, 1);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);

    await program.methods.startGame(new BN(10_000_000), 1).accounts({
      player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
    }).signers([player]).rpc();

    try {
      await program.methods.expireGame().accounts({
        player: player.publicKey, gameSession, houseVault, caller: caller.publicKey, systemProgram: SystemProgram.programId,
      }).signers([caller]).rpc();
      expect.fail('Expected GameNotExpired error');
    } catch (e: unknown) {
      expect((e as Error).message).to.include('GameNotExpired');
    }
  });

  // ─── Test 11: min bet validation ────────────────────────────────────────
  it('rejects bet below minimum (0.001 SOL)', async () => {
    const player = Keypair.generate();
    await airdrop(player.publicKey, 2);
    const [houseVault] = houseVaultPda();
    await airdrop(houseVault, 5);
    const [gameSession] = gameSessionPda(player.publicKey);

    try {
      await program.methods.startGame(new BN(500_000), 10).accounts({
        player: player.publicKey, houseVault, gameSession, systemProgram: SystemProgram.programId,
      }).signers([player]).rpc();
      expect.fail('Expected BetTooSmall error');
    } catch (e: unknown) {
      expect((e as Error).message).to.include('BetTooSmall');
    }
  });
});
