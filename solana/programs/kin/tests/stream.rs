mod common;
use common::*;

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

