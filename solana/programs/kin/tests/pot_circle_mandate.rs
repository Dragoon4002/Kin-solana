use {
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

const T0: i64 = 1_000_000;
const ONE: u64 = 1_000_000;

struct Env {
    svm: LiteSVM,
    payer: Keypair,
    alice: Keypair,
    bob: Keypair,
    carol: Keypair,
    dave: Keypair,
    mint: Pubkey,
}

fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    associated_token::get_associated_token_address(owner, mint)
}

fn setup() -> Env {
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
        MintTo::new(&mut svm, &payer, &mint, &ata(&k.pubkey(), &mint), 100 * ONE).send().unwrap();
    }
    let mut env = Env { svm, payer, alice, bob, carol, dave, mint };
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
    fn ub(&self, k: &Keypair) -> u64 {
        self.bal(&ata(&k.pubkey(), &self.mint))
    }
    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        let r = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        r.map(|_| ()).map_err(|e| format!("{:?} {}", e.err, e.meta.logs.join("\n")))
    }
}

fn expect_err<T: std::fmt::Debug>(r: Result<T, String>, needle: &str) {
    let e = r.expect_err("expected failure");
    assert!(e.contains(needle), "wanted `{needle}` in:\n{e}");
}

fn mk<D: InstructionData, A: ToAccountMetas>(d: D, a: A, rem: &[Pubkey]) -> Instruction {
    let mut m = a.to_account_metas(None);
    for r in rem {
        m.push(AccountMeta::new(*r, false));
    }
    Instruction::new_with_bytes(kin::id(), &d.data(), m)
}

fn pda(seed: &[u8], owner: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(&[seed, owner.as_ref(), &id.to_le_bytes()], &kin::id()).0
}

// =============== pot ===============
fn pot_create(e: &mut Env, id: u64, target: u64, bens: Vec<Pubkey>, bps: Vec<u16>) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let p = pda(b"pot", &alice.pubkey(), id);
    let vault = ata(&p, &e.mint);
    let ix = mk(
        kin::instruction::PotCreate { id, target, bens, bps },
        kin::accounts::PotCreate {
            creator: alice.pubkey(),
            mint: e.mint,
            pot: p,
            vault,
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    e.send(ix, &[&alice]).map(|_| (p, vault))
}

fn pot_contribute(e: &mut Env, who: &Keypair, p: Pubkey, vault: Pubkey, amount: u64, rem: &[Pubkey]) -> Result<(), String> {
    let ix = mk(
        kin::instruction::PotContribute { amount },
        kin::accounts::PotContribute {
            contributor: who.pubkey(),
            mint: e.mint,
            pot: p,
            vault,
            contributor_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        rem,
    );
    e.send(ix, &[who])
}

fn pot_close(e: &mut Env, who: &Keypair, p: Pubkey, vault: Pubkey, rem: &[Pubkey]) -> Result<(), String> {
    let ix = mk(
        kin::instruction::PotClose {},
        kin::accounts::PotClose {
            closer: who.pubkey(),
            creator: e.alice.pubkey(),
            mint: e.mint,
            pot: p,
            vault,
            token_program: token::ID,
        },
        rem,
    );
    e.send(ix, &[who])
}

#[test]
fn pot_terms_rejected() {
    let mut e = setup();
    let (b, c) = (e.bob.pubkey(), e.carol.pubkey());
    expect_err(pot_create(&mut e, 1, 0, vec![b], vec![10_000]), "greater than zero");
    expect_err(pot_create(&mut e, 1, ONE, vec![b, c], vec![5_000, 4_000]), "Invalid split"); // sum != 10000
    expect_err(pot_create(&mut e, 1, ONE, vec![b], vec![5_000, 5_000]), "Invalid split"); // len mismatch
    expect_err(pot_create(&mut e, 1, ONE, vec![], vec![]), "Invalid split");
    expect_err(pot_create(&mut e, 1, ONE, vec![b, c], vec![10_000, 0]), "Invalid split");
    expect_err(pot_create(&mut e, 1, ONE, vec![Pubkey::default()], vec![10_000]), "Invalid split");
    let six = vec![b; 6];
    expect_err(pot_create(&mut e, 1, ONE, six, vec![1_000, 1_000, 1_000, 1_000, 1_000, 5_000]), "Invalid split");
}

#[test]
fn pot_payout_and_close() {
    let mut e = setup();
    let (alice, bob, carol, dave) =
        (e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone(), e.dave.insecure_clone());
    let (b_ata, c_ata) = (ata(&bob.pubkey(), &e.mint), ata(&carol.pubkey(), &e.mint));
    let (p, vault) = pot_create(&mut e, 1, 10 * ONE, vec![bob.pubkey(), carol.pubkey()], vec![7_000, 3_000]).unwrap();

    expect_err(pot_contribute(&mut e, &dave, p, vault, 0, &[]), "greater than zero");
    // under target: no payout, no remaining accounts needed; anyone can contribute
    pot_contribute(&mut e, &dave, p, vault, 6 * ONE, &[]).unwrap();
    assert_eq!(e.bal(&vault), 6 * ONE);
    // crossing target without payout accounts
    expect_err(pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[]), "Wrong accounts");
    // swapped beneficiary ATAs
    expect_err(pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[c_ata, b_ata]), "Wrong recipient");
    // non-beneficiary ATA
    let d_ata = ata(&dave.pubkey(), &e.mint);
    expect_err(pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[b_ata, d_ata]), "Wrong recipient");
    assert_eq!(e.bal(&vault), 6 * ONE); // all failed atomically

    pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[b_ata, c_ata]).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (107 * ONE, 103 * ONE));
    assert_eq!(e.bal(&vault), 2 * ONE); // excess carries over

    // multiple of target in one go: 2 + 20 = 22 -> pays 20
    pot_contribute(&mut e, &dave, p, vault, 20 * ONE, &[b_ata, c_ata]).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (121 * ONE, 109 * ONE));
    assert_eq!(e.bal(&vault), 2 * ONE);

    // close: stranger refused, wrong ATAs refused, beneficiary ok
    expect_err(pot_close(&mut e, &dave, p, vault, &[b_ata, c_ata]), "Not allowed");
    expect_err(pot_close(&mut e, &bob, p, vault, &[c_ata, b_ata]), "Wrong recipient");
    let before = e.svm.get_account(&alice.pubkey()).unwrap().lamports;
    pot_close(&mut e, &bob, p, vault, &[b_ata, c_ata]).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (121 * ONE + 1_400_000, 109 * ONE + 600_000));
    assert!(!e.exists(&p) && !e.exists(&vault));
    assert!(e.svm.get_account(&alice.pubkey()).unwrap().lamports > before); // rent to creator
    // double close impossible
    assert!(pot_close(&mut e, &bob, p, vault, &[b_ata, c_ata]).is_err());
}

#[test]
fn pot_creator_can_close_empty() {
    let mut e = setup();
    let alice = e.alice.insecure_clone();
    let b_ata = ata(&e.bob.pubkey(), &e.mint);
    let bp = e.bob.pubkey();
    let (p, vault) = pot_create(&mut e, 2, ONE, vec![bp], vec![10_000]).unwrap();
    pot_close(&mut e, &alice, p, vault, &[b_ata]).unwrap();
    assert!(!e.exists(&p));
}

// =============== circle ===============
const CONTRIB: u64 = 10 * ONE;
const DEP: u64 = 20 * ONE; // (n-1) * contribution
const PERIOD: i64 = 100;

fn circle_create(e: &mut Env, id: u64, contribution: u64, n: u8, period: i64, deposit: u64) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let c = pda(b"circle", &alice.pubkey(), id);
    let vault = ata(&c, &e.mint);
    let ix = mk(
        kin::instruction::CircleCreate { id, contribution, members_n: n, period_secs: period, deposit },
        kin::accounts::CircleCreate {
            creator: alice.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            creator_ata: ata(&alice.pubkey(), &e.mint),
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    e.send(ix, &[&alice]).map(|_| (c, vault))
}

fn circle_join(e: &mut Env, who: &Keypair, c: Pubkey, vault: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::CircleJoin {},
        kin::accounts::CircleJoin {
            member: who.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            member_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

fn circle_leave(e: &mut Env, who: &Keypair, c: Pubkey, vault: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::CircleLeave {},
        kin::accounts::CircleLeave {
            member: who.pubkey(),
            creator: e.alice.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            member_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

fn circle_pay(e: &mut Env, who: &Keypair, c: Pubkey, vault: Pubkey, round: u8) -> Result<(), String> {
    let ix = mk(
        kin::instruction::CirclePay { round },
        kin::accounts::CirclePay {
            member: who.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            member_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

fn circle_settle(e: &mut Env, c: Pubkey, vault: Pubkey, round: u8, payee: &Keypair, rem: &[Pubkey]) -> Result<(), String> {
    let cranker = e.dave.insecure_clone(); // anyone
    let ix = mk(
        kin::instruction::CircleSettle { round },
        kin::accounts::CircleSettle {
            creator: e.alice.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            payee_ata: ata(&payee.pubkey(), &e.mint),
            token_program: token::ID,
        },
        rem,
    );
    e.send(ix, &[&cranker])
}

fn trio(e: &mut Env, id: u64) -> (Pubkey, Pubkey, Vec<Keypair>, Vec<Pubkey>) {
    let (c, v) = circle_create(e, id, CONTRIB, 3, PERIOD, DEP).unwrap();
    let ms = vec![e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone()];
    for m in &ms[1..] {
        circle_join(e, m, c, v).unwrap();
    }
    let atas = ms.iter().map(|m| ata(&m.pubkey(), &e.mint)).collect();
    (c, v, ms, atas)
}

#[test]
fn circle_terms_rejected() {
    let mut e = setup();
    expect_err(circle_create(&mut e, 1, 0, 3, PERIOD, DEP), "greater than zero");
    expect_err(circle_create(&mut e, 1, CONTRIB, 1, PERIOD, DEP), "Invalid terms");
    expect_err(circle_create(&mut e, 1, CONTRIB, 13, PERIOD, 120 * ONE), "Invalid terms");
    expect_err(circle_create(&mut e, 1, CONTRIB, 3, 0, DEP), "Invalid time window");
    expect_err(circle_create(&mut e, 1, CONTRIB, 3, PERIOD, DEP - 1), "Invalid terms"); // deposit too low
    expect_err(circle_create(&mut e, 1, u64::MAX, 2, PERIOD, u64::MAX), "Math overflow");
    assert_eq!(e.ub(&e.alice.insecure_clone()), 100 * ONE);
}

#[test]
fn circle_join_leave_refund() {
    let mut e = setup();
    let (alice, bob, carol, dave) =
        (e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone(), e.dave.insecure_clone());
    let (c, v) = circle_create(&mut e, 1, CONTRIB, 3, PERIOD, DEP).unwrap();
    assert_eq!(e.ub(&alice), 80 * ONE);
    expect_err(circle_join(&mut e, &alice, c, v), "Already joined");
    circle_join(&mut e, &bob, c, v).unwrap();
    assert_eq!(e.bal(&v), 2 * DEP);
    // non-member can't leave
    expect_err(circle_leave(&mut e, &carol, c, v), "Not a member");
    // bob leaves (before start): refunded, slot freed
    circle_leave(&mut e, &bob, c, v).unwrap();
    assert_eq!(e.ub(&bob), 100 * ONE);
    assert_eq!(e.bal(&v), DEP);
    // order shifts: carol, bob re-join
    circle_join(&mut e, &carol, c, v).unwrap();
    circle_join(&mut e, &bob, c, v).unwrap(); // starts
    expect_err(circle_join(&mut e, &dave, c, v), "already started");
    expect_err(circle_leave(&mut e, &bob, c, v), "already started");
}

#[test]
fn circle_everyone_leaves_closes() {
    let mut e = setup();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let (c, v) = circle_create(&mut e, 1, CONTRIB, 3, PERIOD, DEP).unwrap();
    circle_join(&mut e, &bob, c, v).unwrap();
    circle_leave(&mut e, &alice, c, v).unwrap(); // creator leaves first, circle persists
    assert!(e.exists(&c));
    circle_leave(&mut e, &bob, c, v).unwrap();
    assert!(!e.exists(&c) && !e.exists(&v));
    assert_eq!((e.ub(&alice), e.ub(&bob)), (100 * ONE, 100 * ONE));
}

#[test]
fn circle_full_cycle_all_honest() {
    let mut e = setup();
    let (c, v, ms, atas) = trio(&mut e, 1);
    let dave = e.dave.insecure_clone();
    assert_eq!(e.bal(&v), 3 * DEP);
    expect_err(circle_join(&mut e, &dave, c, v), "already started");
    // not a member / wrong round
    expect_err(circle_pay(&mut e, &dave, c, v, 0), "Not a member");
    expect_err(circle_pay(&mut e, &ms[0], c, v, 1), "Wrong round");
    for r in 0..3u8 {
        // not everyone paid + period not over -> too early
        circle_pay(&mut e, &ms[0], c, v, r).unwrap();
        expect_err(circle_pay(&mut e, &ms[0], c, v, r), "Already paid");
        circle_pay(&mut e, &ms[1], c, v, r).unwrap();
        expect_err(circle_settle(&mut e, c, v, r, &ms[r as usize], &atas), "Round not over");
        circle_pay(&mut e, &ms[2], c, v, r).unwrap();
        // stale round / wrong payee ATA / wrong round
        expect_err(circle_settle(&mut e, c, v, r + 1, &ms[r as usize], &atas), "Wrong round");
        let wrong = &ms[(r as usize + 1) % 3];
        expect_err(circle_settle(&mut e, c, v, r, wrong, &atas), "Wrong recipient");
        if r == 2 {
            // final: remaining accounts must be exactly the member ATAs in order
            expect_err(circle_settle(&mut e, c, v, r, &ms[2], &[]), "Wrong accounts");
            let swapped = vec![atas[1], atas[0], atas[2]];
            expect_err(circle_settle(&mut e, c, v, r, &ms[2], &swapped), "Wrong recipient");
        }
        circle_settle(&mut e, c, v, r, &ms[r as usize], &atas).unwrap();
        if r < 2 {
            assert_eq!(e.ub(&ms[r as usize]), 100 * ONE - DEP - 10 * ONE * (r as u64 + 1) + 30 * ONE);
            // double settle of same round
            expect_err(circle_settle(&mut e, c, v, r, &ms[r as usize], &atas), "Wrong round");
        }
    }
    for m in &ms {
        assert_eq!(e.ub(m), 100 * ONE);
    }
    assert!(!e.exists(&c) && !e.exists(&v));
}

#[test]
fn circle_default_slashed_to_honest() {
    let mut e = setup();
    let (c, v, ms, atas) = trio(&mut e, 1);
    // r0: bob skips; period passes; alice (payee) gets 10+10+10(covered from bob's deposit)
    circle_pay(&mut e, &ms[0], c, v, 0).unwrap();
    circle_pay(&mut e, &ms[2], c, v, 0).unwrap();
    expect_err(circle_settle(&mut e, c, v, 0, &ms[0], &atas), "Round not over");
    e.warp(T0 + PERIOD);
    circle_settle(&mut e, c, v, 0, &ms[0], &atas).unwrap();
    assert_eq!(e.ub(&ms[0]), 100 * ONE - DEP - 10 * ONE + 30 * ONE);
    // r1: bob is payee but defaulted: can't pay, payout forfeited
    expect_err(circle_pay(&mut e, &ms[1], c, v, 1), "Defaulted");
    circle_pay(&mut e, &ms[0], c, v, 1).unwrap();
    circle_pay(&mut e, &ms[2], c, v, 1).unwrap();
    e.warp(T0 + 2 * PERIOD);
    circle_settle(&mut e, c, v, 1, &ms[1], &atas).unwrap();
    assert_eq!(e.ub(&ms[1]), 100 * ONE - DEP); // got nothing
    // r2: carol payee; bob deposit exhausted (20 - 10 - 10) so pot is just 20
    circle_pay(&mut e, &ms[0], c, v, 2).unwrap();
    circle_pay(&mut e, &ms[2], c, v, 2).unwrap();
    e.warp(T0 + 3 * PERIOD);
    circle_settle(&mut e, c, v, 2, &ms[2], &atas).unwrap();
    // forfeited pot (30) split between alice & carol, deposits returned
    assert_eq!(e.ub(&ms[0]), 115 * ONE);
    assert_eq!(e.ub(&ms[2]), 105 * ONE);
    assert_eq!(e.ub(&ms[1]), 80 * ONE);
    assert!(!e.exists(&c) && !e.exists(&v));
}

#[test]
fn circle_double_default_covers_only_deposit() {
    // bob skips every round: deposit slashed round by round, never refunded
    let mut e = setup();
    let (c, v, ms, atas) = trio(&mut e, 1);
    for r in 0..3u8 {
        circle_pay(&mut e, &ms[0], c, v, r).unwrap();
        circle_pay(&mut e, &ms[2], c, v, r).unwrap();
        e.warp(T0 + (r as i64 + 1) * PERIOD);
        circle_settle(&mut e, c, v, r, &ms[r as usize], &atas).unwrap();
    }
    assert_eq!(e.ub(&ms[1]), 80 * ONE);
    assert_eq!(e.ub(&ms[0]) + e.ub(&ms[2]), 220 * ONE);
}

// =============== mandate ===============
fn mandate_create(e: &mut Env, id: u64, payee: Pubkey, amount: u64, period: i64, periods: u32, start: i64) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let m = pda(b"mandate", &alice.pubkey(), id);
    let vault = ata(&m, &e.mint);
    let ix = mk(
        kin::instruction::MandateCreate { id, amount, period_secs: period, periods, start },
        kin::accounts::MandateCreate {
            payer: alice.pubkey(),
            payee,
            mint: e.mint,
            mandate: m,
            vault,
            payer_ata: ata(&alice.pubkey(), &e.mint),
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    e.send(ix, &[&alice]).map(|_| (m, vault))
}

fn collect(e: &mut Env, m: Pubkey, vault: Pubkey, payee_ata: Pubkey) -> Result<(), String> {
    let dave = e.dave.insecure_clone(); // anyone
    let ix = mk(
        kin::instruction::MandateCollect {},
        kin::accounts::MandateCollect {
            payer: e.alice.pubkey(),
            mint: e.mint,
            mandate: m,
            vault,
            payee_ata,
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[&dave])
}

fn cancel(e: &mut Env, who: &Keypair, m: Pubkey, vault: Pubkey, payee_ata: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::MandateCancel {},
        kin::accounts::MandateCancel {
            payer: e.alice.pubkey(),
            mint: e.mint,
            mandate: m,
            vault,
            payee_ata,
            payer_ata: ata(&e.alice.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    // `who` signs as the alice meta slot only when it is alice; otherwise forge signer slot
    let mut ix = ix;
    ix.accounts[0].pubkey = who.pubkey();
    ix.accounts[0].is_signer = true;
    e.send(ix, &[who])
}

#[test]
fn mandate_terms_rejected() {
    let mut e = setup();
    let (bob, alice) = (e.bob.pubkey(), e.alice.pubkey());
    expect_err(mandate_create(&mut e, 1, bob, 0, 100, 4, T0), "greater than zero");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, 100, 0, T0), "greater than zero");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, 0, 4, T0), "Invalid time window");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, -5, 4, T0), "Invalid time window");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, 100, 4, -1), "Invalid time window");
    expect_err(mandate_create(&mut e, 1, bob, u64::MAX, 100, 4, T0), "Math overflow");
    expect_err(mandate_create(&mut e, 1, bob, ONE, i64::MAX, 4, T0), "Math overflow");
    expect_err(mandate_create(&mut e, 1, alice, ONE, 100, 4, T0), "Wrong recipient");
    // more than balance
    assert!(mandate_create(&mut e, 1, bob, 50 * ONE, 100, 4, T0).is_err());
}

#[test]
fn mandate_collect_and_finish() {
    let mut e = setup();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let (b_ata, a_ata) = (ata(&bob.pubkey(), &e.mint), ata(&alice.pubkey(), &e.mint));
    let (m, v) = mandate_create(&mut e, 1, bob.pubkey(), 5 * ONE, 100, 4, T0).unwrap();
    assert_eq!((e.bal(&v), e.ub(&alice)), (20 * ONE, 80 * ONE));
    // first payment is one period after start
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    e.warp(T0 + 99);
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    // wrong payee ATA
    e.warp(T0 + 250);
    expect_err(collect(&mut e, m, v, a_ata), "Wrong recipient");
    collect(&mut e, m, v, b_ata).unwrap();
    assert_eq!((e.ub(&bob), e.bal(&v)), (110 * ONE, 10 * ONE));
    // no double collect
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    // wrong signer cancel
    let carol = e.carol.insecure_clone();
    assert!(cancel(&mut e, &carol, m, v, b_ata).is_err());
    // finish: pays rest, closes
    e.warp(T0 + 10_000);
    collect(&mut e, m, v, b_ata).unwrap();
    assert_eq!(e.ub(&bob), 120 * ONE);
    assert!(!e.exists(&m) && !e.exists(&v));
    assert!(collect(&mut e, m, v, b_ata).is_err());
}

#[test]
fn mandate_future_start_and_cancel() {
    let mut e = setup();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let b_ata = ata(&bob.pubkey(), &e.mint);
    let (m, v) = mandate_create(&mut e, 2, bob.pubkey(), 5 * ONE, 100, 4, T0 + 1_000).unwrap();
    e.warp(T0 + 1_050);
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    e.warp(T0 + 1_150); // 1 due
    // only payer can cancel
    let dave = e.dave.insecure_clone();
    assert!(cancel(&mut e, &dave, m, v, b_ata).is_err());
    assert_eq!(e.bal(&v), 20 * ONE);
    cancel(&mut e, &alice, m, v, b_ata).unwrap();
    assert_eq!(e.ub(&bob), 105 * ONE); // due payment
    assert_eq!(e.ub(&alice), 95 * ONE); // 80 + 15 refund
    assert!(!e.exists(&m) && !e.exists(&v));
}

#[test]
fn mandate_cancel_before_first_due_refunds_all() {
    let mut e = setup();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let b_ata = ata(&bob.pubkey(), &e.mint);
    let (m, v) = mandate_create(&mut e, 3, bob.pubkey(), 5 * ONE, 100, 4, T0).unwrap();
    cancel(&mut e, &alice, m, v, b_ata).unwrap();
    assert_eq!((e.ub(&alice), e.ub(&bob)), (100 * ONE, 100 * ONE));
}
