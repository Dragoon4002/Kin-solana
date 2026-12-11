//! Shared LiteSVM harness for the per-module test files.
#![allow(dead_code, unused_imports)]
pub use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{clock::Clock, instruction::{AccountMeta, Instruction}},
        system_program, InstructionData, ToAccountMetas,
    },
    anchor_spl::{associated_token, token},
    litesvm::LiteSVM,
    litesvm_token::{CreateAssociatedTokenAccount, CreateMint, MintTo},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

pub const T0: i64 = 1_000_000;
/// 1.00 token (6 decimals).
pub const ONE: u64 = 1_000_000;

pub struct Env {
    pub svm: LiteSVM,
    pub payer: Keypair,
    pub alice: Keypair,
    pub bob: Keypair,
    pub carol: Keypair,
    pub dave: Keypair,
    pub mint: Pubkey,
}

pub fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    associated_token::get_associated_token_address(owner, mint)
}

/// Alice holds 100 tokens; bob/carol/dave have empty token accounts.
pub fn setup() -> Env {
    setup_with(false)
}

/// Alice, bob, carol and dave each hold 100 tokens.
pub fn setup_funded() -> Env {
    setup_with(true)
}

fn setup_with(fund_all: bool) -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/kin.so"));
    svm.add_program(kin::id(), bytes).unwrap();
    let (payer, alice, bob, carol, dave) =
        (Keypair::new(), Keypair::new(), Keypair::new(), Keypair::new(), Keypair::new());
    for k in [&payer, &alice, &bob, &carol, &dave] {
        svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
    }
    let mint = CreateMint::new(&mut svm, &payer).decimals(6).send().unwrap();
    for k in [&alice, &bob, &carol, &dave] {
        CreateAssociatedTokenAccount::new(&mut svm, &payer, &mint).owner(&k.pubkey()).send().unwrap();
        if fund_all || k.pubkey() == alice.pubkey() {
            MintTo::new(&mut svm, &payer, &mint, &ata(&k.pubkey(), &mint), 100 * ONE).send().unwrap();
        }
    }
    let mut env = Env { svm, payer, alice, bob, carol, dave, mint };
    env.warp(T0);
    env
}

impl Env {
    pub fn warp(&mut self, t: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = t;
        self.svm.set_sysvar(&c);
    }
    pub fn bal(&self, a: &Pubkey) -> u64 {
        u64::from_le_bytes(self.svm.get_account(a).unwrap().data[64..72].try_into().unwrap())
    }
    pub fn exists(&self, a: &Pubkey) -> bool {
        self.svm.get_account(a).map(|x| x.lamports > 0).unwrap_or(false)
    }
    /// Token balance of `k`'s ATA.
    pub fn ub(&self, k: &Keypair) -> u64 {
        self.bal(&ata(&k.pubkey(), &self.mint))
    }
    /// First signer pays. Err = joined logs.
    pub fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        self.send_all(&[ix], signers)
    }
    /// Several instructions in ONE transaction (all succeed or none), like the app's one-prompt actions.
    pub fn send_all(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> Result<(), String> {
        let msg = Message::new_with_blockhash(ixs, Some(&signers[0].pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        let r = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        r.map(|_| ()).map_err(|e| format!("{:?} {}", e.err, e.meta.logs.join("\n")))
    }
}

pub fn expect_err<T: std::fmt::Debug>(r: Result<T, String>, needle: &str) {
    let e = r.expect_err("expected failure");
    assert!(e.contains(needle), "wanted `{needle}` in:\n{e}");
}

/// Build an ix from anchor data + accounts, appending `rem` as writable remaining accounts.
pub fn mk<D: InstructionData, A: ToAccountMetas>(d: D, a: A, rem: &[Pubkey]) -> Instruction {
    let mut m = a.to_account_metas(None);
    for r in rem {
        m.push(AccountMeta::new(*r, false));
    }
    Instruction::new_with_bytes(kin::id(), &d.data(), m)
}

/// PDA seeded `[prefix, owner, id_le]`.
pub fn pda(seed: &[u8], owner: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(&[seed, owner.as_ref(), &id.to_le_bytes()], &kin::id()).0
}

/// Stream PDA + vault ATA for alice's stream `id`.
pub fn stream_ixs(e: &Env, id: u64) -> (Pubkey, Pubkey) {
    let pda = Pubkey::find_program_address(&[b"stream", e.alice.pubkey().as_ref(), &id.to_le_bytes()], &kin::id()).0;
    (pda, ata(&pda, &e.mint))
}
