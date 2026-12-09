use std::io::{self, Read, Write};
use std::panic::{self, AssertUnwindSafe};
use std::process::ExitCode;
use std::time::Instant;

use orthel_abi::{decode_request, encode_request, encode_response};
use orthel_core::layout;

/// Binary streaming batch mode:
/// Reads length-prefixed (u32 LE) OTHL v1 request frames from stdin until EOF.
/// For each frame, writes:
///   [status: u8]        0 = ok, 1 = decode_err, 2 = layout_err, 3 = panic
///   [codec_exact: u8]   1 = encode_request(decode_request(frame)) == frame, 0 = mismatch
///   [elapsed_us: u64 LE]
///   [payload_len: u32 LE]
///   [payload: bytes]    OTHL v1 response bytes (if status==0) or UTF-8 error message
pub fn run_batch() -> ExitCode {
    let mut stdin = io::stdin().lock();
    let mut stdout = io::BufWriter::new(io::stdout().lock());

    loop {
        let mut len_buf = [0u8; 4];
        match stdin.read_exact(&mut len_buf) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(e) => {
                eprintln!("Failed reading frame length: {e}");
                return ExitCode::from(1);
            }
        }
        let frame_len = u32::from_le_bytes(len_buf) as usize;
        let mut frame = vec![0u8; frame_len];
        if let Err(e) = stdin.read_exact(&mut frame) {
            eprintln!("Failed reading frame payload ({frame_len} bytes): {e}");
            return ExitCode::from(1);
        }

        let start = Instant::now();
        let outcome = panic::catch_unwind(AssertUnwindSafe(|| match decode_request(&frame) {
            Err(err) => (1u8, 0u8, format!("{err:?}").into_bytes()),
            Ok((graph, options)) => {
                let re_encoded = encode_request(&graph, &options);
                let codec_exact = u8::from(re_encoded == frame);
                match layout(&graph, &options) {
                    Ok(result) => {
                        let resp_bytes = encode_response(&result);
                        (0u8, codec_exact, resp_bytes)
                    }
                    Err(err) => (2u8, codec_exact, format!("{err:?}").into_bytes()),
                }
            }
        }));
        let elapsed_us = start.elapsed().as_micros().min(u64::MAX as u128) as u64;

        let (status, codec_exact, payload) = match outcome {
            Ok(v) => v,
            Err(_) => (3u8, 0u8, b"panic during batch execution".to_vec()),
        };

        let write_res = (|| -> io::Result<()> {
            stdout.write_all(&[status, codec_exact])?;
            stdout.write_all(&elapsed_us.to_le_bytes())?;
            stdout.write_all(&(payload.len() as u32).to_le_bytes())?;
            stdout.write_all(&payload)?;
            Ok(())
        })();

        if let Err(e) = write_res {
            eprintln!("Failed writing batch response: {e}");
            return ExitCode::from(1);
        }
    }

    if let Err(e) = stdout.flush() {
        eprintln!("Failed flushing stdout: {e}");
        return ExitCode::from(1);
    }

    ExitCode::SUCCESS
}
