use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{clock::Clock, instruction::Instruction},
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

const T0: i64 = 1_000_000;
const ONE: u64 = 1_000_000; // 1.00 USDC

struct Env {
    svm: LiteSVM,
    payer: Keypair,
    alice: Keypair,
    bob: Keypair,
    mint: Pubkey,
}

fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    associated_token::get_associated_token_address(owner, mint)
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/kin.so"));
    svm.add_program(kin::id(), bytes).unwrap();
    let (payer, alice, bob) = (Keypair::new(), Keypair::new(), Keypair::new());
    for k in [&payer, &alice, &bob] {
        svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
    }
    let mint = CreateMint::new(&mut svm, &payer).decimals(6).send().unwrap();
    for k in [&alice, &bob] {
        CreateAssociatedTokenAccount::new(&mut svm, &payer, &mint).owner(&k.pubkey()).send().unwrap();
    }
    MintTo::new(&mut svm, &payer, &mint, &ata(&alice.pubkey(), &mint), 100 * ONE).send().unwrap();
    let mut env = Env { svm, payer, alice, bob, mint };
    env.warp(T0);
    env
}

impl Env {
    fn warp(&mut self, t: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = t;
        self.svm.set_sysvar(&c);
    }
    fn bal(&self, a: &Pubkey) -> u64 {
        u64::from_le_bytes(self.svm.get_account(a).unwrap().data[64..72].try_into().unwrap())
    }
    fn exists(&self, a: &Pubkey) -> bool {
        self.svm.get_account(a).map(|x| x.lamports > 0).unwrap_or(false)
    }
    /// First signer pays. Err = joined logs.
    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        let r = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        r.map(|_| ()).map_err(|e| format!("{:?} {}", e.err, e.meta.logs.join("\n")))
    }
}

fn expect_err(r: Result<(), String>, needle: &str) {
    let e = r.expect_err("expected failure");
    assert!(e.contains(needle), "wanted `{needle}` in:\n{e}");
}

// ---------- names ----------
fn claim_ix(owner: &Pubkey, handle: &str) -> Instruction {
    Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::ClaimName { handle: handle.into() }.data(),
        kin::accounts::ClaimName {
            owner: *owner,
            name: Pubkey::find_program_address(&[b"name", handle.as_bytes()], &kin::id()).0,
            owner_record: Pubkey::find_program_address(&[b"owner", owner.as_ref()], &kin::id()).0,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

#[test]
fn names() {
    let mut e = setup();
    let (a, b) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    e.send(claim_ix(&a.pubkey(), "alice"), &[&a]).unwrap();
    // taken
    expect_err(e.send(claim_ix(&b.pubkey(), "alice"), &[&b]), "already in use");
    // one per wallet
    expect_err(e.send(claim_ix(&a.pubkey(), "alice2"), &[&a]), "already in use");
    // invalid
    for bad in ["ab", "Bob", "has space", "waytoolonghandle_over20"] {
        expect_err(e.send(claim_ix(&b.pubkey(), bad), &[&b]), "Invalid handle");
    }
    e.send(claim_ix(&b.pubkey(), "bob_1"), &[&b]).unwrap();
}

// ---------- escrow ----------
fn esc_pda(sender: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(&[b"escrow", sender.as_ref(), &id.to_le_bytes()], &kin::id()).0
}

#[derive(Clone)]
struct Args {
    id: u64,
    amount: u64,
    to: Pubkey,
    claim_key: Pubkey,
    approver: Pubkey,
    unlock_at: i64,
    expires_at: i64,
    auto_approve_at: i64,
}
fn args(id: u64) -> Args {
    Args {
        id,
        amount: 10 * ONE,
        to: Pubkey::default(),
        claim_key: Pubkey::default(),
        approver: Pubkey::default(),
        unlock_at: 0,
        expires_at: 0,
        auto_approve_at: 0,
    }
}

fn create(e: &mut Env, a: &Args) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let pda = esc_pda(&alice.pubkey(), a.id);
    let vault = ata(&pda, &e.mint);
    let ix = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::EscrowCreate {
            args: kin::EscrowArgs {
                id: a.id,
                amount: a.amount,
                to: a.to,
                claim_key: a.claim_key,
                approver: a.approver,
                unlock_at: a.unlock_at,
                expires_at: a.expires_at,
                auto_approve_at: a.auto_approve_at,
            },
        }
        .data(),
        kin::accounts::EscrowCreate {
            sender: alice.pubkey(),
            mint: e.mint,
            escrow: pda,
            vault,
            sender_ata: ata(&alice.pubkey(), &e.mint),
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    e.send(ix, &[&alice]).map(|_| (pda, vault))
}

fn release_ix(e: &Env, esc: Pubkey, vault: Pubkey, recipient_ata: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::EscrowRelease {}.data(),
        kin::accounts::EscrowRelease {
            sender: e.alice.pubkey(),
            mint: e.mint,
            escrow: esc,
            vault,
            recipient_ata,
            token_program: token::ID,
        }
        .to_account_metas(None),
    )
}

#[test]
fn escrow_release_timelock() {
    let mut e = setup();
    let (bob, payer) = (e.bob.pubkey(), e.payer.insecure_clone());
    let alice_ata = ata(&e.alice.pubkey(), &e.mint);
    let bob_ata = ata(&bob, &e.mint);
    let mut a = args(1);
    a.to = bob;
    a.unlock_at = T0 + 100;
    let (esc, vault) = create(&mut e, &a).unwrap();
    assert_eq!(e.bal(&vault), 10 * ONE);
    assert_eq!(e.bal(&alice_ata), 90 * ONE);

    // too early
    let ix = release_ix(&e, esc, vault, bob_ata);
    expect_err(e.send(ix.clone(), &[&payer]), "Not unlocked yet");
    // wrong recipient token account (alice's) is refused
    let ix_bad = release_ix(&e, esc, vault, alice_ata);
    e.warp(T0 + 100);
    expect_err(e.send(ix_bad, &[&payer]), "Wrong recipient");
    // anyone cranks it
    e.send(ix.clone(), &[&payer]).unwrap();
    assert_eq!(e.bal(&bob_ata), 10 * ONE);
    assert!(!e.exists(&esc) && !e.exists(&vault), "closed");
    // no double release
    expect_err(e.send(ix, &[&payer]), "");
}

#[test]
fn escrow_approval_flow() {
    let mut e = setup();
    let (bob, payer) = (e.bob.insecure_clone(), e.payer.insecure_clone());
    let alice = e.alice.insecure_clone();
    let bob_ata = ata(&bob.pubkey(), &e.mint);
    let mut a = args(2);
    a.to = bob.pubkey();
    a.approver = alice.pubkey(); // payer approves the invoice
    a.auto_approve_at = T0 + 500;
    let (esc, vault) = create(&mut e, &a).unwrap();
    let rel = release_ix(&e, esc, vault, bob_ata);
    expect_err(e.send(rel.clone(), &[&payer]), "Waiting for approval");

    let approve = |who: &Pubkey| {
        Instruction::new_with_bytes(
            kin::id(),
            &kin::instruction::EscrowApprove {}.data(),
            kin::accounts::EscrowApprove { approver: *who, escrow: esc }.to_account_metas(None),
        )
    };
    // recipient cannot self-approve
    expect_err(e.send(approve(&bob.pubkey()), &[&bob]), "Not allowed");
    e.send(approve(&alice.pubkey()), &[&alice]).unwrap();
    e.send(rel, &[&payer]).unwrap();
    assert_eq!(e.bal(&bob_ata), 10 * ONE);
}

#[test]
fn escrow_auto_approve_and_reject() {
    let mut e = setup();
    let (bob, payer, alice) = (e.bob.insecure_clone(), e.payer.insecure_clone(), e.alice.insecure_clone());
    let bob_ata = ata(&bob.pubkey(), &e.mint);
    let alice_ata = ata(&alice.pubkey(), &e.mint);
    // auto-approve after time
    let mut a = args(3);
    a.to = bob.pubkey();
    a.approver = alice.pubkey();
    a.auto_approve_at = T0 + 500;
    let (esc, vault) = create(&mut e, &a).unwrap();
    let rel = release_ix(&e, esc, vault, bob_ata);
    expect_err(e.send(rel.clone(), &[&payer]), "Waiting for approval");
    e.warp(T0 + 500);
    e.send(rel, &[&payer]).unwrap();
    assert_eq!(e.bal(&bob_ata), 10 * ONE);

    // approver rejects -> refund to sender; only the approver may
    let mut a = args(4);
    a.to = bob.pubkey();
    a.approver = bob.pubkey().max(Pubkey::new_unique()); // some third party
    let third = Keypair::new();
    a.approver = third.pubkey();
    e.svm.airdrop(&third.pubkey(), 1_000_000_000).unwrap();
    let (esc, vault) = create(&mut e, &a).unwrap();
    let before = e.bal(&alice_ata);
    let mint = e.mint;
    let reject = |who: &Pubkey, esc: Pubkey, vault: Pubkey| {
        Instruction::new_with_bytes(
            kin::id(),
            &kin::instruction::EscrowReject {}.data(),
            kin::accounts::EscrowReject {
                approver: *who,
                sender: alice.pubkey(),
                mint,
                escrow: esc,
                vault,
                sender_ata: alice_ata,
                token_program: token::ID,
            }
            .to_account_metas(None),
        )
    };
    expect_err(e.send(reject(&bob.pubkey(), esc, vault), &[&bob]), "Not allowed");
    e.send(reject(&third.pubkey(), esc, vault), &[&third]).unwrap();
    assert_eq!(e.bal(&alice_ata), before + 10 * ONE);
    assert!(!e.exists(&esc));
}

fn claim_ix2(e: &Env, key: &Pubkey, esc: Pubkey, vault: Pubkey, dest: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::EscrowClaim {}.data(),
        kin::accounts::EscrowClaim {
            claim_key: *key,
            sender: e.alice.pubkey(),
            mint: e.mint,
            escrow: esc,
            vault,
            destination: dest,
            token_program: token::ID,
        }
        .to_account_metas(None),
    )
}

#[test]
fn escrow_claim_link_and_refund() {
    let mut e = setup();
    let (bob, alice) = (e.bob.insecure_clone(), e.alice.insecure_clone());
    let key = Keypair::new();
    e.svm.airdrop(&key.pubkey(), 1_000_000_000).unwrap();
    let bob_ata = ata(&bob.pubkey(), &e.mint);
    let alice_ata = ata(&alice.pubkey(), &e.mint);

    // claim link must have an expiry
    let mut a = args(5);
    a.claim_key = key.pubkey();
    expect_err(create(&mut e, &a).map(|_| ()), "Invalid time window");
    // both `to` and claim_key is refused
    let mut both = a.clone();
    both.to = bob.pubkey();
    both.expires_at = T0 + 1000;
    expect_err(create(&mut e, &both).map(|_| ()), "Wrong claim mode");

    a.expires_at = T0 + 1000;
    let (esc, vault) = create(&mut e, &a).unwrap();
    // wrong key
    let thief = Keypair::new();
    e.svm.airdrop(&thief.pubkey(), 1_000_000_000).unwrap();
    expect_err(e.send(claim_ix2(&e, &thief.pubkey(), esc, vault, bob_ata), &[&thief]), "Not allowed");
    // right key picks any destination
    e.send(claim_ix2(&e, &key.pubkey(), esc, vault, bob_ata), &[&key]).unwrap();
    assert_eq!(e.bal(&bob_ata), 10 * ONE);
    assert!(!e.exists(&esc));

    // refund path: unclaimed link
    let mut a = args(6);
    a.claim_key = key.pubkey();
    a.expires_at = T0 + 2000;
    let (esc, vault) = create(&mut e, &a).unwrap();
    let before = e.bal(&alice_ata);
    let mint = e.mint;
    let refund = |esc: Pubkey, vault: Pubkey| {
        Instruction::new_with_bytes(
            kin::id(),
            &kin::instruction::EscrowRefund {}.data(),
            kin::accounts::EscrowRefund {
                sender: alice.pubkey(),
                mint,
                escrow: esc,
                vault,
                sender_ata: alice_ata,
                token_program: token::ID,
            }
            .to_account_metas(None),
        )
    };
    expect_err(e.send(refund(esc, vault), &[&alice]), "Not expired yet");
    e.warp(T0 + 2000);
    // expired: claim refused, refund allowed (only by sender)
    expect_err(e.send(claim_ix2(&e, &key.pubkey(), esc, vault, bob_ata), &[&key]), "");
    e.send(refund(esc, vault), &[&alice]).unwrap();
    assert_eq!(e.bal(&alice_ata), before + 10 * ONE);
    assert!(!e.exists(&esc) && !e.exists(&vault));
}

// ---------- stream ----------
fn stream_ixs(e: &Env, id: u64) -> (Pubkey, Pubkey) {
    let pda = Pubkey::find_program_address(&[b"stream", e.alice.pubkey().as_ref(), &id.to_le_bytes()], &kin::id()).0;
    (pda, ata(&pda, &e.mint))
}

#[test]
fn stream_withdraw_and_cancel() {
    let mut e = setup();
    let (alice, bob, payer) = (e.alice.insecure_clone(), e.bob.insecure_clone(), e.payer.insecure_clone());
    let (alice_ata, bob_ata) = (ata(&alice.pubkey(), &e.mint), ata(&bob.pubkey(), &e.mint));
    let (s, vault) = stream_ixs(&e, 1);
    let create = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::StreamCreate { id: 1, total: 100 * ONE / 2, start: T0, end: T0 + 1000 }.data(),
        kin::accounts::StreamCreate {
            payer: alice.pubkey(),
            payee: bob.pubkey(),
            mint: e.mint,
            stream: s,
            vault,
            payer_ata: alice_ata,
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    e.send(create, &[&alice]).unwrap();
    assert_eq!(e.bal(&vault), 50 * ONE);

    let withdraw = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::StreamWithdraw {}.data(),
        kin::accounts::StreamWithdraw {
            payer: alice.pubkey(),
            mint: e.mint,
            stream: s,
            vault,
            payee_ata: bob_ata,
            token_program: token::ID,
        }
        .to_account_metas(None),
    );
    // nothing vested yet
    expect_err(e.send(withdraw.clone(), &[&payer]), "Nothing to withdraw");
    e.warp(T0 + 200); // 20%
    e.send(withdraw.clone(), &[&payer]).unwrap();
    assert_eq!(e.bal(&bob_ata), 10 * ONE);
    // same second: nothing more
    expect_err(e.send(withdraw.clone(), &[&payer]), "Nothing to withdraw");

    // cancel at 50%: payee gets 25 total, payer gets rest
    e.warp(T0 + 500);
    let before = e.bal(&alice_ata);
    let mint = e.mint;
    let cancel = |who: &Keypair| {
        Instruction::new_with_bytes(
            kin::id(),
            &kin::instruction::StreamCancel {}.data(),
            kin::accounts::StreamCancel {
                payer: who.pubkey(),
                mint,
                stream: s,
                vault,
                payee_ata: bob_ata,
                payer_ata: alice_ata,
                token_program: token::ID,
            }
            .to_account_metas(None),
        )
    };
    expect_err(e.send(cancel(&bob), &[&bob]), "");
    e.send(cancel(&alice), &[&alice]).unwrap();
    assert_eq!(e.bal(&bob_ata), 25 * ONE);
    assert_eq!(e.bal(&alice_ata), before + 25 * ONE);
    assert!(!e.exists(&s) && !e.exists(&vault));
}

#[test]
fn stream_full_withdraw_closes() {
    let mut e = setup();
    let (alice, bob, payer) = (e.alice.insecure_clone(), e.bob.insecure_clone(), e.payer.insecure_clone());
    let (alice_ata, bob_ata) = (ata(&alice.pubkey(), &e.mint), ata(&bob.pubkey(), &e.mint));
    let (s, vault) = stream_ixs(&e, 2);
    let create = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::StreamCreate { id: 2, total: 20 * ONE, start: T0, end: T0 + 100 }.data(),
        kin::accounts::StreamCreate {
            payer: alice.pubkey(),
            payee: bob.pubkey(),
            mint: e.mint,
            stream: s,
            vault,
            payer_ata: alice_ata,
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    e.send(create, &[&alice]).unwrap();
    e.warp(T0 + 10_000);
    let withdraw = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::StreamWithdraw {}.data(),
        kin::accounts::StreamWithdraw {
            payer: alice.pubkey(),
            mint: e.mint,
            stream: s,
            vault,
            payee_ata: bob_ata,
            token_program: token::ID,
        }
        .to_account_metas(None),
    );
    e.send(withdraw, &[&payer]).unwrap();
    assert_eq!(e.bal(&bob_ata), 20 * ONE);
    assert!(!e.exists(&s) && !e.exists(&vault));
}

// ---------- audit regressions ----------
#[test]
fn stream_donation_cannot_block_final_withdraw() {
    let mut e = setup();
    let (alice, bob, payer) = (e.alice.insecure_clone(), e.bob.insecure_clone(), e.payer.insecure_clone());
    let (alice_ata, bob_ata) = (ata(&alice.pubkey(), &e.mint), ata(&bob.pubkey(), &e.mint));
    let (s, vault) = stream_ixs(&e, 3);
    let mint = e.mint;
    let mk = |start: i64| {
        Instruction::new_with_bytes(
            kin::id(),
            &kin::instruction::StreamCreate { id: 3, total: 20 * ONE, start, end: T0 + 100 }.data(),
            kin::accounts::StreamCreate {
                payer: alice.pubkey(), payee: bob.pubkey(), mint, stream: s, vault,
                payer_ata: alice_ata, token_program: token::ID,
                associated_token_program: associated_token::ID, system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    };
    expect_err(e.send(mk(-5), &[&alice]), "Invalid time window"); // negative start
    e.send(mk(T0), &[&alice]).unwrap();
    // 1 unit donated straight into the vault
    MintTo::new(&mut e.svm, &payer, &mint, &vault, 1).send().unwrap();
    e.warp(T0 + 1000);
    let withdraw = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::StreamWithdraw {}.data(),
        kin::accounts::StreamWithdraw {
            payer: alice.pubkey(), mint, stream: s, vault, payee_ata: bob_ata, token_program: token::ID,
        }
        .to_account_metas(None),
    );
    e.send(withdraw, &[&payer]).unwrap();
    assert_eq!(e.bal(&bob_ata), 20 * ONE + 1); // donation swept to payee
    assert!(!e.exists(&s) && !e.exists(&vault));
}

#[test]
fn escrow_reject_blocked_after_approval_and_self_approver() {
    let mut e = setup();
    let (bob, alice) = (e.bob.insecure_clone(), e.alice.insecure_clone());
    let alice_ata = ata(&alice.pubkey(), &e.mint);
    // approver == sender is allowed; after auto-approve time reject must fail
    let mut a = args(10);
    a.to = bob.pubkey();
    a.approver = alice.pubkey();
    a.auto_approve_at = T0 + 50;
    let (esc, vault) = create(&mut e, &a).unwrap();
    let mint = e.mint;
    let reject = Instruction::new_with_bytes(
        kin::id(),
        &kin::instruction::EscrowReject {}.data(),
        kin::accounts::EscrowReject {
            approver: alice.pubkey(), sender: alice.pubkey(), mint, escrow: esc, vault,
            sender_ata: alice_ata, token_program: token::ID,
        }
        .to_account_metas(None),
    );
    e.warp(T0 + 50);
    expect_err(e.send(reject, &[&alice]), "Already approved");

    // claim-link approver may not be the claim key
    let key = Keypair::new();
    let mut b = args(11);
    b.claim_key = key.pubkey();
    b.approver = key.pubkey();
    b.expires_at = T0 + 10_000;
    expect_err(create(&mut e, &b).map(|_| ()), "Not allowed");
}
