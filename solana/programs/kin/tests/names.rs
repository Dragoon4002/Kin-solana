mod common;
use common::*;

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

