use anchor_lang::prelude::*;

#[error_code]
pub enum KinError {
    #[msg("Invalid handle")]
    InvalidHandle,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Invalid time window")]
    BadTimes,
    #[msg("Not unlocked yet")]
    Locked,
    #[msg("Waiting for approval")]
    NotApproved,
    #[msg("Expired")]
    Expired,
    #[msg("Not expired yet")]
    NotExpired,
    #[msg("Wrong recipient")]
    WrongRecipient,
    #[msg("Not allowed")]
    Unauthorized,
    #[msg("Wrong claim mode")]
    WrongMode,
    #[msg("Nothing to withdraw")]
    NothingDue,
    #[msg("Math overflow")]
    Overflow,
    #[msg("Invalid split")]
    BadSplit,
    #[msg("Wrong accounts")]
    BadAccounts,
    #[msg("Invalid terms")]
    BadTerms,
    #[msg("Not a member")]
    NotMember,
    #[msg("Already joined")]
    AlreadyJoined,
    #[msg("Already paid")]
    AlreadyPaid,
    #[msg("Circle not active")]
    NotActive,
    #[msg("Circle already started")]
    AlreadyStarted,
    #[msg("Circle is full")]
    Full,
    #[msg("Wrong round")]
    WrongRound,
    #[msg("Round not over")]
    RoundNotOver,
    #[msg("Defaulted")]
    IsDefaulted,
    #[msg("Already approved")]
    AlreadyApproved,
    #[msg("Can't open your own packet")]
    OwnPacket,
    #[msg("All shares are taken")]
    PacketEmpty,
}
